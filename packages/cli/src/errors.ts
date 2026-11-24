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

/** CoreError codes with a spec exit code; any other CoreError is unexpected (10). */
const CORE_EXIT: Readonly<Record<string, ExitCode>> = {
  'invalid-config': EXIT.invalid,
  'invalid-seed': EXIT.invalid,
  'unsupported-project': EXIT.unsupported,
  'toolchain-missing': EXIT.toolchain,
  'framework-build-failed': EXIT.buildFailed,
};

/** Any thrown value → what to print and the exit code. */
export function toCliError(error: unknown): { error: CliError; unexpected?: Error } {
  if (error instanceof CliError) return { error };
  const code = error instanceof CoreError ? CORE_EXIT[error.code] : undefined;
  if (error instanceof CoreError && code !== undefined) {
    return { error: new CliError(code, error.message, error.fix, error.details) };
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
