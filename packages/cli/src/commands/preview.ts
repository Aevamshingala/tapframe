// `tapframe preview` and `tapframe serve-runtime` (spec › CLI package › Commands; Runtime origin ›
// Hosting, Phase 1). preview: build (or --file), then the playground on --port (default 4280) and the
// runtime origin on the next port (4281), and open the browser. serve-runtime: the runtime alone.
import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CoreError, unpack } from '@tapframe/core';
import { PLAYGROUND_DIR, RUNTIME_DIR } from '../assets.js';
import { CliError, EXIT, type ExitCode } from '../errors.js';
import type { Logger } from '../logger.js';
import { listen, runtimeHeaders, staticHandler, type RunningServer } from '../serve.js';
import { buildProject, type BuildAdapters } from './build.js';

export const PLAYGROUND_PORT = 4280;
export const RUNTIME_PORT = 4281;
/** Where the playground page fetches the demo (its default `src`). */
export const DEMO_PATH = '/demo.tapframe';
/** The runtime origin written in apps/playground/index.html, replaced with the real one. */
const PLAYGROUND_RUNTIME_ATTR = 'runtime-origin="http://localhost:4281"';

export type ServeDeps = {
  runtimeDir?: string;
  playgroundDir?: string;
  /** Opens a URL in the browser. Default: the platform's opener. */
  openUrl?: (url: string) => void;
  /** Resolves when the servers should stop. Default: Ctrl+C / SIGTERM. */
  untilStopped?: () => Promise<void>;
  buildAdapter?: BuildAdapters;
};

export type PreviewOptions = {
  projectDir: string;
  cliVersion: string;
  file?: string;
  port?: number;
  open?: boolean;
  /** Phone shown in the playground (`?device=`): the player's `device` attribute, no rebuild. */
  device?: string;
  /** Platform look in the playground (`?look=`); by default the device's own. */
  look?: 'android' | 'ios';
};

export type Preview = {
  file: string;
  playground: RunningServer;
  runtime: RunningServer;
  close(): Promise<void>;
};

/** Opens `url` with the platform's default browser; failures are only logged. */
export function defaultOpenUrl(url: string, log?: Logger): void {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', url]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  try {
    const child = spawn(cmd as string, args as string[], {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    });
    child.on('error', () => log?.warn(`Couldn't open a browser. Open ${url} yourself.`));
    child.unref();
  } catch {
    log?.warn(`Couldn't open a browser. Open ${url} yourself.`);
  }
}

const untilSignal = () =>
  new Promise<void>((done) => {
    const stop = () => {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      done();
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  });

async function assertAssets(dir: string, files: string[]): Promise<void> {
  for (const file of files) {
    try {
      await access(join(dir, file));
    } catch {
      throw new CliError(
        EXIT.unexpected,
        `The CLI's ${file} is missing from ${dir}.`,
        'Reinstall tapframe (in the repo: pnpm build).',
      );
    }
  }
}

/** Checks a demo file before serving it: it must exist and pass the same checks the runtime makes. */
async function checkDemoFile(path: string): Promise<void> {
  let data: Uint8Array;
  try {
    data = new Uint8Array(await readFile(path));
  } catch {
    throw new CliError(
      EXIT.invalid,
      `--file: ${path} wasn't found.`,
      'Pass the path of a .tapframe file, e.g. --file dist/app.tapframe.',
    );
  }
  try {
    unpack(data);
  } catch (error) {
    if (error instanceof CoreError) {
      throw new CliError(EXIT.invalid, `--file: ${error.message}`, error.fix, error.details);
    }
    throw error;
  }
}

export function runtimeServer(
  port: number,
  dir = RUNTIME_DIR,
  label?: Parameters<typeof listen>[2],
) {
  return listen(staticHandler({ root: dir, headers: runtimeHeaders }), port, label);
}

/** Preview never picks another port by itself (M1.11-b): a clash is an error naming the port's role. */
const PREVIEW_PORT_FIX =
  'Stop whatever uses it, or pass a different --port (the playground uses it, the runtime the next one).';

/** Starts both servers; the caller closes them. */
export async function startPreview(
  opts: PreviewOptions,
  log: Logger,
  deps: ServeDeps = {},
): Promise<Preview> {
  const runtimeDir = deps.runtimeDir ?? RUNTIME_DIR;
  const playgroundDir = deps.playgroundDir ?? PLAYGROUND_DIR;
  await assertAssets(runtimeDir, ['runtime.html', 'runtime.js', 'sw.js']);
  await assertAssets(playgroundDir, ['index.html', 'player.js']);
  const port = opts.port ?? PLAYGROUND_PORT;
  if (port === 65535) {
    throw new CliError(
      EXIT.invalid,
      '--port: 65535 leaves no port for the runtime (it uses --port + 1).',
      'Use a lower port, e.g. --port 4280.',
    );
  }

  let file: string;
  if (opts.file !== undefined) {
    file = resolve(opts.projectDir, opts.file);
    await checkDemoFile(file);
  } else {
    file = (
      await buildProject(
        { projectDir: opts.projectDir, cliVersion: opts.cliVersion },
        log,
        deps.buildAdapter,
      )
    ).path;
  }

  const runtime = await runtimeServer(port === 0 ? 0 : port + 1, runtimeDir, {
    role: 'the runtime origin, --port + 1',
    fix: PREVIEW_PORT_FIX,
  });
  let playground: RunningServer;
  try {
    playground = await listen(
      staticHandler({
        root: playgroundDir,
        routes: { [DEMO_PATH]: file },
        transform: (path, body) =>
          path === '/' || path === '/index.html'
            ? Buffer.from(
                body
                  .toString('utf8')
                  .replace(PLAYGROUND_RUNTIME_ATTR, `runtime-origin="${runtime.url}"`),
              )
            : body,
      }),
      port,
      { role: 'the playground', fix: PREVIEW_PORT_FIX },
    );
  } catch (error) {
    await runtime.close();
    throw error;
  }
  return {
    file,
    playground,
    runtime,
    close: async () => {
      await Promise.all([playground.close(), runtime.close()]);
    },
  };
}

export async function runPreview(
  opts: PreviewOptions,
  log: Logger,
  deps: ServeDeps = {},
): Promise<ExitCode> {
  const preview = await startPreview(opts, log, deps);
  const query = new URLSearchParams({
    ...(opts.device !== undefined ? { device: opts.device } : {}),
    ...(opts.look !== undefined ? { look: opts.look } : {}),
  }).toString();
  const url = `${preview.playground.url}/${query ? `?${query}` : ''}`;
  log.success(`Playground: ${url}  (demo: ${preview.file})`);
  log.info(`Runtime origin: ${preview.runtime.url}`);
  log.info('Press Ctrl+C to stop.');
  if (opts.open !== false) (deps.openUrl ?? ((u) => defaultOpenUrl(u, log)))(url);
  await (deps.untilStopped ?? untilSignal)();
  await preview.close();
  return EXIT.ok;
}

export async function runServeRuntime(
  opts: { port?: number },
  log: Logger,
  deps: ServeDeps = {},
): Promise<ExitCode> {
  const dir = deps.runtimeDir ?? RUNTIME_DIR;
  await assertAssets(dir, ['runtime.html', 'runtime.js', 'sw.js']);
  const server = await runtimeServer(opts.port ?? RUNTIME_PORT, dir);
  log.success(`Runtime origin: ${server.url}`);
  log.info(`Point your player at it: <tap-frame runtime-origin="${server.url}" src="…">`);
  log.info('Press Ctrl+C to stop.');
  await (deps.untilStopped ?? untilSignal)();
  await server.close();
  return EXIT.ok;
}
