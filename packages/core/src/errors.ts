export type CoreErrorCode =
  | 'invalid-config'
  | 'invalid-manifest'
  | 'unsafe-path'
  | 'symlink'
  | 'too-large'
  | 'missing-file'
  | 'unsafe-workspace'
  // Same names as the runtime's error codes, so the CLI and runtime report alike.
  | 'integrity'
  | 'unsupported-format';

/** Error with a stable code and a plain-English fix (spec rule 8). The CLI maps codes to exit codes. */
export class CoreError extends Error {
  override readonly name = 'CoreError';

  constructor(
    readonly code: CoreErrorCode,
    message: string,
    readonly fix?: string,
    /** One line per problem, e.g. each invalid config field. */
    readonly details: string[] = [],
  ) {
    super(message);
  }
}
