export type CoreErrorCode =
  | 'invalid-config'
  | 'invalid-manifest'
  | 'unsafe-path'
  | 'symlink'
  | 'too-large'
  | 'missing-file'
  | 'unsafe-workspace'
  | 'invalid-seed'
  // Adapters (spec › Exit codes): the CLI maps these to 3, 4 and 5.
  | 'unsupported-project'
  | 'toolchain-missing'
  | 'framework-build-failed'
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

/** A file that isn't a valid .tapframe zip. */
export function unsupportedFormat(reason: string): CoreError {
  return new CoreError(
    'unsupported-format',
    `This isn't a valid .tapframe file: ${reason}`,
    'Build it again with tapframe build.',
  );
}

/** A file whose contents don't match what it declares (hashes, sizes, limits). */
export function integrityError(reason: string): CoreError {
  return new CoreError(
    'integrity',
    `The .tapframe file is damaged or was changed after it was built: ${reason}`,
    'Build it again with tapframe build.',
  );
}
