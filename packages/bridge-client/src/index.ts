// The tiny library the React Native shims use to talk to the player (spec › Shims). Everything goes
// through the client script's `window.__tapframe`; replies are matched to requests there, by
// `replyTo` only. Hand-written so the shims stay free of zod; `index.test.ts` checks it agrees with
// `@tapframe/schema`. Nothing here throws or rejects.

/** A request with a reply resolves with this value after 60 s (spec › Bridge messages). */
export const REPLY_TIMEOUT_MS = 60_000;

export type Replies = {
  'share.open': { action: 'shared' | 'dismissed' };
  'purchase.sheet': { result: 'purchased' | 'cancelled' };
  'biometric.prompt': { success: boolean };
  'camera.capture': { ok: true };
};
export type ReplyType = keyof Replies;

/** What a request resolves to when the player doesn't answer, answers wrongly, or isn't there. */
export const TIMEOUT_REPLIES: { readonly [K in ReplyType]: Replies[K] } = {
  'share.open': { action: 'dismissed' },
  'purchase.sheet': { result: 'cancelled' },
  'biometric.prompt': { success: false },
  'camera.capture': { ok: true },
};

const VALID_REPLY: { [K in ReplyType]: (p: Record<string, unknown>) => boolean } = {
  'share.open': (p) => p.action === 'shared' || p.action === 'dismissed',
  'purchase.sheet': (p) => p.result === 'purchased' || p.result === 'cancelled',
  'biometric.prompt': (p) => typeof p.success === 'boolean',
  'camera.capture': (p) => p.ok === true,
};

/** Path of the default sample photo shipped with the runtime. */
export const SAMPLE_PHOTO_URL = '/__tapframe/samples/photo.jpg';

type ShimEntry = { shim?: unknown; options?: unknown };
type TapframeApi = {
  manifest?: { shims?: Record<string, ShimEntry>; platformLook?: unknown } | null;
  send?: (type: string, payload?: unknown) => unknown;
};
type SeedStorage = { storage?: unknown; secureStorage?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isThenable = (v: unknown): v is PromiseLike<unknown> =>
  isObject(v) && typeof (v as { then?: unknown }).then === 'function';

function tapframe(): TapframeApi | undefined {
  try {
    const api = (globalThis as { __tapframe?: unknown }).__tapframe;
    return isObject(api) ? (api as TapframeApi) : undefined;
  } catch {
    return undefined;
  }
}

/** Sends an event (no reply), e.g. `haptics.impact`. Outside a demo it does nothing. */
export function emit(type: string, payload: Record<string, unknown> = {}): void {
  try {
    const p = tapframe()?.send?.(type, payload);
    if (isThenable(p)) p.then(undefined, () => {});
  } catch {
    // no player: nothing to tell
  }
}

/**
 * Sends a request and resolves with the player's reply, or with the timeout value when there is no
 * player, the reply isn't one this type allows, or nothing arrives within `timeoutMs`.
 */
export function request<T extends ReplyType>(
  type: T,
  payload: Record<string, unknown>,
  timeoutMs = REPLY_TIMEOUT_MS,
): Promise<Replies[T]> {
  const fallback = (): Replies[T] => ({ ...TIMEOUT_REPLIES[type] });
  return new Promise((resolve) => {
    let done = false;
    const finish = (value: Replies[T]) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(fallback()), timeoutMs);
    try {
      const p = tapframe()?.send?.(type, payload);
      if (!isThenable(p)) return finish(fallback());
      p.then(
        (r) => finish(isObject(r) && VALID_REPLY[type](r) ? (r as Replies[T]) : fallback()),
        () => finish(fallback()),
      );
    } catch {
      finish(fallback());
    }
  });
}

/**
 * The options of every `manifest.shims` entry that uses `shimId`, merged in manifest order. One shim
 * file can stand in for several packages (`camera`: expo-camera and expo-image-picker).
 */
export function shimOptions(shimId: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  try {
    for (const entry of Object.values(tapframe()?.manifest?.shims ?? {})) {
      if (isObject(entry) && entry.shim === shimId && isObject(entry.options)) {
        Object.assign(out, entry.options);
      }
    }
  } catch {
    // unreadable manifest: defaults
  }
  return out;
}

/** The manifest's platform look, `android` when unknown. */
export function platformLook(): 'android' | 'ios' {
  try {
    return tapframe()?.manifest?.platformLook === 'ios' ? 'ios' : 'android';
  } catch {
    return 'android';
  }
}

/** A `seed/storage.json` map (`storage` or `secureStorage`), from the session's boot data. */
export function seedStorage(kind: 'storage' | 'secureStorage'): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const boot = (globalThis as { __tapframe_boot?: { storage?: SeedStorage } }).__tapframe_boot;
    const map = boot?.storage?.[kind];
    if (isObject(map)) {
      for (const [k, v] of Object.entries(map)) if (typeof v === 'string') out[k] = v;
    }
  } catch {
    // no boot data: empty
  }
  return out;
}

/** URL of a file under `seed/files/`, e.g. `photos/cat.jpg` → `/__seed/files/photos/cat.jpg`. */
export function seedFileUrl(path: string): string {
  const segments = String(path)
    .replace(/^\/*(seed\/files\/)?/, '')
    .split('/')
    .filter((s) => s !== '' && s !== '.' && s !== '..');
  return '/__seed/files/' + segments.map(encodeURIComponent).join('/');
}

const logged = new Set<string>();

/** Logs `[tapframe] <module>.<fn>` the first time it's called for that pair. */
export function logOnce(module: string, fn: string): void {
  const key = `${module}.${fn}`;
  if (logged.has(key)) return;
  logged.add(key);
  try {
    console.info(`[tapframe] ${key}`);
  } catch {
    // no console
  }
}
