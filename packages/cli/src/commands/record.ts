// `tapframe record` (spec › CLI package › Commands; M3.2): the app's own web dev server with the
// recording proxy in front. The developer opens the proxy's URL and uses the app; the recorder
// script in the page reports responses from the --hosts it sees, and on Ctrl+C (or q + Enter) they
// are cleaned like core.pack cleans a HAR (SEC-R3), scanned for secrets and saved to `seed.network`
// (default seed/network.har) as HAR 1.2. An existing file is never replaced without --force.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  mergeReports,
  safeUrlLabel,
  sanitizeHar,
  secretWarnings,
  WARN_FILE_BYTES,
} from '@tapframe/core';
import { loadProjectConfig } from '../config.js';
import { spawnDevServer, freePort, waitForDevServer, type DevServer } from '../dev-server.js';
import { CliError, EXIT, invalidArg, type ExitCode } from '../errors.js';
import { DEFAULT_HAR_PATH, HarExistsError, resolveHarTarget, writeHarFile } from '../har-file.js';
import {
  compactEntries,
  harDocument,
  isHarDocument,
  KEPT_REQUEST_HEADERS,
  MAX_BODY_BYTES,
  parseHosts,
  Recording,
} from '../har-record.js';
import type { Logger } from '../logger.js';
import { recorderScript } from '../recorder-script.js';
import { reportPath, startRecordProxy } from '../record-proxy.js';
import {
  defaultBuildAdapters,
  detectFramework,
  FRAMEWORK_NAMES,
  type BuildAdapters,
} from './build.js';
import { defaultOpenUrl } from './preview.js';

/** The proxy's default port: next to preview's 4280/4281, clear of the E2E range 4280–4284. */
export const RECORD_PORT = 4290;
/** A first Flutter compile or Metro start can take minutes on a cold machine. */
export const DEV_SERVER_TIMEOUT_MS = 10 * 60_000;

export type RecordOptions = {
  projectDir: string;
  cliVersion: string;
  hosts?: string;
  port?: number;
  force?: boolean;
  append?: boolean;
  open?: boolean;
};

export type RecordDeps = {
  buildAdapter?: BuildAdapters;
  openUrl?: (url: string) => void;
  /**
   * Resolves when recording should stop. Default: Ctrl+C, SIGTERM, or q + Enter. Listening starts
   * before the dev server does; `signal` aborts when the CLI stops for another reason.
   */
  untilStopped?: (signal: AbortSignal) => Promise<void>;
  /** Called with the proxy URL once the dev server answers (tests drive the page from here). */
  onReady?: (url: string) => void;
  readyTimeoutMs?: number;
  spawn?: typeof spawnDevServer;
  now?: () => Date;
};

type HarDoc = { log: Record<string, unknown> & { entries: unknown[] } } & Record<string, unknown>;

/**
 * Ctrl+C, SIGTERM, or a line `q` on stdin (Windows can't send a child process a Ctrl+C). Aborting
 * `signal` removes the listeners and releases stdin; the promise then stays pending.
 */
export function untilStopRequested(signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    const stdin = process.stdin;
    const onData = (chunk: Buffer | string) => {
      if (
        String(chunk)
          .split(/\r?\n/)
          .some((line) => line.trim().toLowerCase() === 'q')
      )
        stop();
    };
    const release = () => {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      stdin.off('data', onData);
      stdin.pause();
      (stdin as { unref?: () => void }).unref?.();
    };
    const stop = () => {
      release();
      done();
    };
    if (signal.aborted) return;
    signal.addEventListener('abort', release, { once: true });
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    stdin.on('data', onData);
    stdin.on('error', () => undefined);
    stdin.resume();
  });
}

async function readHar(path: string, shown: string): Promise<HarDoc> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, 'utf8'));
  } catch {
    throw new CliError(
      EXIT.invalid,
      `${shown} isn't valid JSON, so --append can't add to it.`,
      'Fix or remove the file, or pass --force to replace it.',
    );
  }
  if (!isHarDocument(value)) {
    throw new CliError(
      EXIT.invalid,
      `${shown} isn't a HAR file (it has no log.entries list).`,
      'Fix or remove the file, or pass --force to replace it.',
    );
  }
  return value as HarDoc;
}

export async function runRecord(
  opts: RecordOptions,
  log: Logger,
  deps: RecordDeps = {},
): Promise<ExitCode> {
  const projectDir = resolve(opts.projectDir);
  if (opts.hosts === undefined) {
    throw new CliError(
      EXIT.invalid,
      '--hosts: is required.',
      'List the API hosts to record, e.g. tapframe record --hosts api.example.com. Only these hosts are recorded.',
    );
  }
  const hosts = parseHosts(opts.hosts);
  if (opts.force && opts.append) {
    throw invalidArg(
      '--append',
      "can't be combined with --force.",
      'Pass --force to replace the recording, or --append to add to it.',
    );
  }

  // Config and target file first, so mistakes fail before a dev server starts.
  const { config } = await loadProjectConfig(projectDir, log);
  const shown = config.seed.network ?? DEFAULT_HAR_PATH;
  const target = await resolveHarTarget(projectDir, shown, 'seed.network');
  if (target.exists && !opts.force && !opts.append) {
    throw new CliError(
      EXIT.invalid,
      `${shown} already exists.`,
      'Pass --append to add the new responses to it, or --force to replace it. Nothing was changed.',
    );
  }
  if (target.exists && opts.append) await readHar(target.path, shown);

  const { adapter, framework } = await detectFramework(
    projectDir,
    deps.buildAdapter ?? defaultBuildAdapters(),
  );
  const name = FRAMEWORK_NAMES[framework];
  if (framework === 'react-native') await adapter.assertExpoInstalled?.(projectDir);
  if (!adapter.devServer) {
    throw new CliError(
      EXIT.unsupported,
      `tapframe record can't start a ${name} dev server.`,
      'Record the network in your browser instead (DevTools › Network › Save all as HAR) and set seed.network to that file.',
    );
  }
  const toolchain = await adapter.checkToolchain(projectDir);
  if (!toolchain.ok) {
    throw new CliError(
      EXIT.toolchain,
      toolchain.message ??
        `The ${framework === 'flutter' ? 'Flutter' : 'Expo'} toolchain is missing.`,
    );
  }

  const recording = new Recording(hosts, deps.now);
  let warnedFull = false;
  const devPort = await freePort();
  const token = randomBytes(18).toString('base64url');
  const proxy = await startRecordProxy({
    port: opts.port ?? RECORD_PORT,
    upstreamPort: devPort,
    token,
    script: recorderScript({
      endpoint: reportPath(token),
      hosts,
      maxBody: MAX_BODY_BYTES,
      keepRequestHeaders: KEPT_REQUEST_HEADERS,
    }),
    label: {
      role: 'the recording proxy',
      fix: 'Stop whatever uses it, or pass a different --port.',
    },
    onReport: (report) => {
      const outcome = recording.add(report);
      if (outcome.kind === 'entry') {
        const { request, response } = outcome.entry;
        log.info(`Recorded ${request.method} ${safeUrlLabel(request.url)} → ${response.status}`);
      } else if (outcome.kind === 'skipped') {
        log.warn(`Not recorded: ${outcome.label}: ${outcome.reason}.`);
      } else if (outcome.kind === 'full' && !warnedFull) {
        warnedFull = true;
        log.warn('The recording is full (5000 responses or 100 MB); later responses are ignored.');
      } else if (outcome.kind === 'rejected') {
        log.debug(`Ignored a report from the page (${outcome.reason}).`);
      }
    },
  });

  // A second Ctrl+C while stopping would otherwise kill the CLI before the file is saved.
  const holdOn = () => log.warn('Stopping and saving the recording, one moment…');
  // Listening for Ctrl+C starts now: stopping during the dev server's start still stops it.
  const listening = new AbortController();
  const stopRequested = (deps.untilStopped ?? untilStopRequested)(listening.signal).then(
    () => 'requested' as const,
  );
  let dev: DevServer | undefined;
  try {
    const cmd = adapter.devServer(projectDir, { port: devPort });
    log.info(
      `Starting the ${name} dev server (${[cmd.command, ...cmd.args].join(' ')}). The first start can take a few minutes…`,
    );
    dev = (deps.spawn ?? spawnDevServer)(cmd, projectDir, (line) => log.debug(line));
    const ready = await Promise.race([
      waitForDevServer(devPort, dev.exited, {
        timeoutMs: deps.readyTimeoutMs ?? DEV_SERVER_TIMEOUT_MS,
        signal: listening.signal,
      }),
      stopRequested.then(() => ({ kind: 'stopped' }) as const),
    ]);
    if (ready.kind === 'stopped') {
      process.on('SIGINT', holdOn);
      log.info('Stopped before the dev server was ready; nothing was recorded.');
      await dev.stop();
      await proxy.close();
      process.off('SIGINT', holdOn);
      return EXIT.ok;
    }
    if (ready.kind !== 'ready') {
      throw new CliError(
        EXIT.buildFailed,
        ready.kind === 'exited'
          ? `The ${name} dev server stopped before it was ready (exit code ${ready.code ?? 'none'}).`
          : `The ${name} dev server didn't answer within ${Math.round((deps.readyTimeoutMs ?? DEV_SERVER_TIMEOUT_MS) / 60_000)} minutes.`,
        `Check that the app starts with the framework's own dev server, then run tapframe record again (--verbose shows its output).`,
        dev.lastLines(),
      );
    }
    const url = `${proxy.url}/`;
    log.success(`Recording. Open ${url} and use the app.`);
    log.info(`Only responses from ${hosts.join(', ')} are recorded.`);
    log.info('Press Ctrl+C (or type q and Enter) to stop and save.');
    if (opts.open !== false) (deps.openUrl ?? ((u) => defaultOpenUrl(u, log)))(url);
    deps.onReady?.(proxy.url);
    const stopped = await Promise.race([
      stopRequested,
      dev.exited.then(() => 'dev-server' as const),
    ]);
    process.on('SIGINT', holdOn);
    if (stopped === 'dev-server') log.warn('The dev server stopped; saving what was recorded.');
  } catch (error) {
    await dev?.stop();
    await proxy.close();
    throw error;
  } finally {
    listening.abort();
  }
  try {
    await dev?.stop();
    await proxy.close();
    return await save({ opts, log, recording, target: target.path, shown, config });
  } finally {
    process.off('SIGINT', holdOn);
  }
}

async function save(input: {
  opts: RecordOptions;
  log: Logger;
  recording: Recording;
  target: string;
  shown: string;
  config: Awaited<ReturnType<typeof loadProjectConfig>>['config'];
}): Promise<ExitCode> {
  const { opts, log, recording, target, shown, config } = input;
  if (recording.entries.length === 0) {
    log.warn(`Nothing was recorded, so ${shown} wasn't changed.`);
    log.info(
      'Check that the app requests one of the --hosts while you use it through the recording URL.',
    );
    return EXIT.ok;
  }
  // --append merges with the file as it is now (it may have changed while recording).
  const current = await resolveHarTarget(opts.projectDir, shown, 'seed.network');
  const base = opts.append && current.exists ? await readHar(target, shown) : undefined;
  const all = [...(base?.log.entries ?? []), ...recording.entries];
  const kept = compactEntries(all, config.seed.ignoreParams);
  // SEC-R3 again over the whole file (an appended HAR may hold headers from elsewhere); the
  // scan names locations and kinds only.
  const clean = sanitizeHar(harDocument(kept, opts.cliVersion, base), shown);
  const report = mergeReports(clean.report, recording.removed);
  for (const line of secretWarnings(report, 'record')) log.warn(line);

  const text = `${JSON.stringify(clean.har, null, 2)}\n`;
  let savedTo = shown;
  try {
    await writeHarFile(target, text, base || opts.force ? 'replace' : 'create');
  } catch (error) {
    if (!(error instanceof HarExistsError)) throw error;
    // Created by something else while recording: keep both, never replace it.
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const other = target.replace(/(\.har)?$/i, `.recorded-${stamp}.har`);
    await writeHarFile(other, text, 'create');
    savedTo = other;
    log.warn(`${shown} appeared while recording, so it was left alone.`);
  }
  const added = recording.entries.length;
  const compacted = all.length - kept.length;
  log.success(
    `Saved ${added} response${added === 1 ? '' : 's'} to ${savedTo}${base ? ' (added to the existing ones)' : ''}${compacted ? `; ${compacted} repeated response${compacted === 1 ? '' : 's'} left out (replay is the same)` : ''}.`,
  );
  if (Buffer.byteLength(text) > WARN_FILE_BYTES) {
    log.warn(
      `The recording is ${(Buffer.byteLength(text) / 1024 / 1024).toFixed(1)} MB; demos over 10 MB load slowly.`,
    );
  }
  if (!config.seed.network) {
    log.info(
      `tapframe build packs it once tapframe.config.json has "seed": { "network": "${DEFAULT_HAR_PATH}" }.`,
    );
  }
  return EXIT.ok;
}
