// Runs the developer's Flutter SDK (spec › Tech stack: execa). Injectable so tests never spawn
// flutter. execa resolves `flutter.bat` on Windows through PATHEXT.
import { execa } from 'execa';

export type RunResult = { exitCode: number; stdout: string; stderr: string };
export type RunOptions = {
  /** Each output line as it arrives (for --verbose). */
  onLine?: (line: string) => void;
  timeoutMs?: number;
};
export type Runner = (
  command: string,
  args: readonly string[],
  cwd: string,
  opts?: RunOptions,
) => Promise<RunResult>;

/** `flutter pub get` may download packages, so it gets more time than an Expo CLI call. */
export const RUN_TIMEOUT_MS = 300_000;

export const runProcess: Runner = async (command, args, cwd, opts = {}) => {
  const child = execa(command, args, {
    cwd,
    reject: false,
    stdin: 'ignore',
    all: true,
    timeout: opts.timeoutMs ?? RUN_TIMEOUT_MS,
  });
  const { onLine } = opts;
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
    stdout: String(r.stdout ?? ''),
    stderr: String(r.stderr ?? ''),
  };
};

/** The last `n` lines of a command's output, for error messages. */
export function lastLines(text: string, n = 40): string[] {
  return text.trimEnd().split(/\r?\n/).slice(-n);
}
