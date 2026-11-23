// Exit codes (spec › CLI package › Exit codes) and the error type every command throws.
import { CoreError } from '@tapframe/core';

export const EXIT = {
  ok: 0,
  doctorBlocking: 1,
  invalid: 2,
  unsupported: 3,
  toolchain: 4,
  buildFailed: 5,
  unexpected: 10,
} as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** A user-facing failure: plain-English message, a fix (spec rule 8), and the exit code. */
export class CliError extends Error {
  override readonly name = 'CliError';

  constructor(
    readonly exitCode: ExitCode,
    message: string,
    readonly fix?: string,
    /** One line per problem, e.g. each invalid field. */
    readonly details: string[] = [],
  ) {
    super(message);
  }
}

/** Invalid arguments: `field` is the flag or argument, as the user typed it. */
export const invalidArg = (field: string, problem: string, fix: string) =>
  new CliError(EXIT.invalid, `${field}: ${problem}`, fix);

/** CoreError codes that mean the developer's input is wrong (exit 2); the rest are unexpected. */
const CORE_INVALID: ReadonlySet<string> = new Set(['invalid-config', 'invalid-seed']);

/** Any thrown value → what to print and the exit code. */
export function toCliError(error: unknown): { error: CliError; unexpected?: Error } {
  if (error instanceof CliError) return { error };
  if (error instanceof CoreError && CORE_INVALID.has(error.code)) {
    return { error: new CliError(EXIT.invalid, error.message, error.fix, error.details) };
  }
  const cause = error instanceof Error ? error : new Error(String(error));
  return {
    error: new CliError(
      EXIT.unexpected,
      `Something went wrong: ${cause.message}`,
      'Run the command again with --verbose to see the details. If it keeps happening, report it with that output.',
    ),
    unexpected: cause,
  };
}
