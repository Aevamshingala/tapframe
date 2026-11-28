// Spec › Flutter adapter › checkToolchain. Read only: it never installs or upgrades anything.
import { lastLines, runProcess, type Runner } from './run.js';
import { atLeast, parseVersion } from './versions.js';

/** Minimum Flutter version (DECISIONS M2.1-a: 3.22.3 and 3.50.1 tested). */
export const MIN_FLUTTER = '3.22.0';
export const FLUTTER_NOT_FOUND =
  "Flutter SDK not found. Install it from flutter.dev and make sure 'flutter' is on your PATH.";
export const VERSION_ARGS = ['--version', '--machine'] as const;

export type ToolchainResult = { ok: boolean; message?: string };
export type ToolchainDeps = { run?: Runner };

/** What the build needs from `flutter --version --machine`. */
export type FlutterVersion = { version: string; dartSdkVersion?: string; channel?: string };

/** Parses `flutter --version --machine`. Flutter can print notices before the JSON object. */
export function parseVersionOutput(stdout: string): FlutterVersion | null {
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  let value: unknown;
  try {
    value = JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
  const v = (value ?? {}) as Record<string, unknown>;
  const version = [v.frameworkVersion, v.flutterVersion].find((x) => typeof x === 'string');
  if (typeof version !== 'string' || !parseVersion(version)) return null;
  return {
    version,
    ...(typeof v.dartSdkVersion === 'string' ? { dartSdkVersion: v.dartSdkVersion } : {}),
    ...(typeof v.channel === 'string' ? { channel: v.channel } : {}),
  };
}

type VersionResult =
  | { kind: 'ok'; flutter: FlutterVersion }
  | { kind: 'not-found' }
  | { kind: 'failed'; output: string[] };

/** Runs `flutter --version --machine` in the project (the PATH's Flutter, as the build will use). */
export async function readFlutterVersion(
  projectDir: string,
  run: Runner = runProcess,
): Promise<VersionResult> {
  const r = await run('flutter', VERSION_ARGS, projectDir).catch(() => ({
    exitCode: 1,
    stdout: '',
    stderr: '',
  }));
  const output = `${r.stdout}\n${r.stderr}`.trim();
  // A missing command produces no output at all; a broken SDK says why.
  if (r.exitCode !== 0)
    return output ? { kind: 'failed', output: lastLines(output) } : { kind: 'not-found' };
  const flutter = parseVersionOutput(r.stdout);
  return flutter ? { kind: 'ok', flutter } : { kind: 'failed', output: lastLines(output) };
}

export async function checkToolchain(
  projectDir: string,
  deps: ToolchainDeps = {},
): Promise<ToolchainResult> {
  const r = await readFlutterVersion(projectDir, deps.run);
  if (r.kind === 'not-found') return { ok: false, message: FLUTTER_NOT_FOUND };
  if (r.kind === 'failed') {
    return {
      ok: false,
      message: `flutter --version --machine didn't report a Flutter version. Run it in a terminal and fix what it shows, then run the command again.\n${r.output.join('\n')}`,
    };
  }
  const min = parseVersion(MIN_FLUTTER)!;
  if (!atLeast(parseVersion(r.flutter.version)!, min)) {
    return {
      ok: false,
      message: `Tapframe needs Flutter 3.22 or newer; you have ${r.flutter.version}. Install a newer Flutter (for example with flutter upgrade), then run the command again.`,
    };
  }
  return { ok: true };
}
