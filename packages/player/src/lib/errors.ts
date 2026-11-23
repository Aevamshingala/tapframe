// Player error codes and what the visitor sees (spec › Player › Error codes).

export type ErrorCode =
  | 'fetch-failed'
  | 'too-large'
  | 'runtime-timeout'
  | 'sw-unavailable'
  | 'integrity'
  | 'unsupported-format'
  | 'unsupported-src'
  | 'same-origin-runtime';

export type ErrorAction = 'retry' | 'new-tab' | null;

export const ERRORS: Record<ErrorCode, { text: string; action: ErrorAction }> = {
  'fetch-failed': { text: "Couldn't load this demo.", action: 'retry' },
  'too-large': { text: 'This demo is too large to load.', action: null },
  'runtime-timeout': { text: "Demo didn't start.", action: 'retry' },
  'sw-unavailable': { text: "This browser can't run the demo here.", action: 'new-tab' },
  integrity: { text: 'This demo file is damaged.', action: null },
  'unsupported-format': { text: 'Update the Tapframe player to play this demo.', action: null },
  'unsupported-src': { text: "Hosted demos aren't available yet.", action: null },
  // Developer-facing: logged to the console; the visitor sees a generic card.
  'same-origin-runtime': { text: "This demo can't start.", action: null },
};

export class PlayerError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** A `runtime.error` code we know, or `unsupported-format` for anything else. */
export function toErrorCode(code: unknown): ErrorCode {
  return typeof code === 'string' && code in ERRORS ? (code as ErrorCode) : 'unsupported-format';
}
