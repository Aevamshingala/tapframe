// Runs the project's own Expo CLI (spec › Tech stack: execa). Injectable so tests never spawn npx.
import { execa } from 'execa';

export type RunResult = { exitCode: number; stdout: string; stderr: string };
export type Runner = (command: string, args: readonly string[], cwd: string) => Promise<RunResult>;

export const runProcess: Runner = async (command, args, cwd) => {
  const r = await execa(command, args, { cwd, reject: false, stdin: 'ignore', timeout: 120_000 });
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
