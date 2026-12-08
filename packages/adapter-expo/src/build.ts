// Spec › Expo / React Native adapter › build: config and Metro overrides, shim map, environment,
// `expo export`, output check and status bar. Writes only inside `ctx.workDir`.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CoreError, type BuildContext, type BuildOutput } from '@tapframe/core';
import { execa } from 'execa';
import { readExpoConfig } from './app-info.js';
import { findWorkspace, monorepoPaths } from './monorepo.js';
import { lastLines, runProcess, type Runner, type RunResult } from './run.js';
import { scan } from './scan.js';
import {
  BASE_URL,
  buildShimMap,
  writeConfigOverride,
  writeMetroOverride,
  writeShimMap,
} from './wrappers.js';

/** Build step 4. */
export const EXPORT_ENV: Readonly<Record<string, string>> = {
  EXPO_PUBLIC_TAPFRAME: '1',
  CI: '1',
  NODE_ENV: 'production',
};
/** Build step 5, relative to the workspace. */
export const OUT_DIR = '.tapframe/out';
export const EXPORT_ARGS = [
  'expo',
  'export',
  '--platform',
  'web',
  '--output-dir',
  OUT_DIR,
  '--clear',
] as const;
/** Generous: a cold export of the default template takes about a minute (Spike 1). */
export const EXPORT_TIMEOUT_MS = 20 * 60_000;
export const DEFAULT_STATUS_BAR: NonNullable<BuildOutput['statusBar']> = {
  style: 'dark-content',
  background: '#ffffff',
};

export type ExportRunner = (
  args: readonly string[],
  opts: { cwd: string; env: Record<string, string>; onLine?: (line: string) => void },
) => Promise<RunResult>;

/** Runs `npx expo export …`, passing each output line to `onLine` (for --verbose). */
export const runExport: ExportRunner = async (args, { cwd, env, onLine }) => {
  const child = execa('npx', args, {
    cwd,
    env,
    reject: false,
    stdin: 'ignore',
    all: true,
    timeout: EXPORT_TIMEOUT_MS,
  });
  if (onLine && child.all) {
    let pending = '';
    child.all.on('data', (chunk: Buffer) => {
      const lines = (pending + chunk.toString()).split(/\r?\n/);
      pending = lines.pop() ?? '';
      for (const line of lines) onLine(line);
    });
    child.all.on('end', () => pending && onLine(pending));
  }
  const r = await child;
  return {
    exitCode: typeof r.exitCode === 'number' ? r.exitCode : 1,
    stdout: String(r.all ?? r.stdout ?? ''),
    stderr: String(r.stderr ?? ''),
  };
};

/**
 * Build step 6: the `src` / `href` of every `<script>` and `<link>` in index.html that points at
 * this server must start with `/app/`. Absolute `http(s):` and `data:` URLs aren't the build's
 * own files, so they're left alone. Returns the offending URLs.
 */
export function urlsOutsideBase(html: string): string[] {
  const bad: string[] = [];
  for (const tag of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    for (const attr of tag[0].matchAll(
      /\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    )) {
      const url = (attr[1] ?? attr[2] ?? attr[3] ?? '').trim();
      if (/^(?:https?:)?\/\//i.test(url) || /^data:/i.test(url)) continue;
      if (!url.startsWith(`${BASE_URL}/`)) bad.push(url);
    }
  }
  return bad;
}

export async function verifyOutput(webDir: string): Promise<void> {
  let html: string;
  try {
    html = await readFile(join(webDir, 'index.html'), 'utf8');
  } catch {
    throw new CoreError(
      'framework-build-failed',
      'expo export finished but wrote no index.html.',
      'Check that the app builds for web with npx expo export --platform web, then run tapframe build again.',
    );
  }
  const bad = urlsOutsideBase(html);
  if (bad.length > 0) {
    throw new CoreError(
      'framework-build-failed',
      `The web build isn't served from ${BASE_URL}/: ${bad.length} script or style URL${bad.length === 1 ? '' : 's'} in index.html ${bad.length === 1 ? "doesn't" : "don't"} start with ${BASE_URL}/.`,
      `Tapframe sets experiments.baseUrl to "${BASE_URL}". If your app config sets baseUrl or overrides the web output, remove that, then build again.`,
      bad.slice(0, 10),
    );
  }
}

/**
 * Build step 7. `androidStatusBar.barStyle` / `backgroundColor` when set; otherwise from
 * `userInterfaceStyle`: `dark` → light text on black, anything else → the defaults (M1.10-b).
 */
export function statusBarFrom(config: unknown): NonNullable<BuildOutput['statusBar']> {
  const c = (typeof config === 'object' && config !== null ? config : {}) as Record<
    string,
    unknown
  >;
  const bar = (
    typeof c.androidStatusBar === 'object' && c.androidStatusBar !== null ? c.androidStatusBar : {}
  ) as Record<string, unknown>;
  const dark = c.userInterfaceStyle === 'dark';
  const style =
    bar.barStyle === 'light-content' || bar.barStyle === 'dark-content'
      ? bar.barStyle
      : dark
        ? 'light-content'
        : DEFAULT_STATUS_BAR.style;
  const background =
    typeof bar.backgroundColor === 'string' && bar.backgroundColor.trim() !== ''
      ? bar.backgroundColor.trim()
      : dark
        ? '#000000'
        : DEFAULT_STATUS_BAR.background;
  return { style, background };
}

export type BuildDeps = {
  /** The CLI's `assets/rn-shims/` folder. */
  shimsDir: string;
  /** `npx expo config` (tests inject a fake). */
  run?: Runner;
  /** `npx expo export` (tests inject a fake). */
  exportRunner?: ExportRunner;
  env?: Record<string, string | undefined>;
};

/** The Expo adapter's `build` (spec › Adapter interface). */
export async function build(ctx: BuildContext, deps: BuildDeps): Promise<BuildOutput> {
  const { workDir, log } = ctx;
  const configFile = await writeConfigOverride(workDir);
  log.debug(`Set experiments.baseUrl and web.output in ${configFile}`);
  const workspace = await findWorkspace(ctx.projectDir);
  const monorepo = await monorepoPaths(ctx.projectDir, workDir, workspace);
  if (workspace && monorepo) {
    log.debug(`Workspace root (${workspace.manager}): ${workspace.root}`);
    log.debug(`Metro also watches: ${monorepo.watchFolders.join(', ') || 'nothing'}`);
  }
  const metroFile = await writeMetroOverride(workDir, deps.shimsDir, monorepo);
  log.debug(`Wrote ${metroFile}`);

  const shimMap = await buildShimMap(await scan(ctx.projectDir, ctx.config), deps.shimsDir);
  await writeShimMap(workDir, shimMap);
  const shimmed = Object.keys(shimMap);
  log.debug(`Shims: ${shimmed.length > 0 ? shimmed.join(', ') : 'none'}`);

  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(deps.env ?? process.env)) if (v !== undefined) env[k] = v;
  Object.assign(env, EXPORT_ENV);
  const result = await (deps.exportRunner ?? runExport)(EXPORT_ARGS, {
    cwd: workDir,
    env,
    onLine: (line) => log.debug(line),
  });
  if (result.exitCode !== 0) {
    throw new CoreError(
      'framework-build-failed',
      `expo export failed (exit code ${result.exitCode}). Its last lines:`,
      'Fix the error above (the app should build with npx expo export --platform web), then run tapframe build again. Use --keep-temp to inspect the build folder.',
      lastLines(`${result.stdout}\n${result.stderr}`),
    );
  }

  const webDir = join(workDir, OUT_DIR);
  await verifyOutput(webDir);
  const statusBar = statusBarFrom(await readExpoConfig(workDir, deps.run ?? runProcess));
  return { webDir, statusBar };
}
