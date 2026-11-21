// Bridge envelopes for the runtime page. Hand-written checks keep zod's bridge schemas out of
// runtime.js; `messages.test.ts` checks they agree with `@tapframe/schema`.
import type { PlatformLook } from '@tapframe/schema';

export const SESSION_ID = /^[A-Za-z0-9_-]{16,128}$/;
const MAX_PATH = 2048;

export type LoadRequest = {
  id: string;
  file: ArrayBuffer;
  sessionId: string;
  device: string;
  platformLook: PlatformLook;
  startPath?: string;
};

export type Envelope = {
  tapframe: 1;
  type: string;
  id: string;
  payload: unknown;
};

/**
 * Parses postMessage data as `runtime.load`. Returns null for anything that isn't a
 * `runtime.load` envelope (ignored), or `{ error }` when the envelope is right but the payload isn't.
 */
export function parseLoadRequest(data: unknown): LoadRequest | { error: string } | null {
  if (!isObject(data) || data.tapframe !== 1 || data.type !== 'runtime.load') return null;
  if (typeof data.id !== 'string' || data.id === '' || 'replyTo' in data) return null;
  const p = data.payload;
  if (!isObject(p)) return { error: 'The load message has no payload.' };
  if (!(p.file instanceof ArrayBuffer)) return { error: 'The load message has no file.' };
  if (typeof p.sessionId !== 'string' || !SESSION_ID.test(p.sessionId)) {
    return { error: 'The load message has an invalid session id.' };
  }
  if (typeof p.device !== 'string') return { error: 'The load message has no device.' };
  if (p.platformLook !== 'android' && p.platformLook !== 'ios') {
    return { error: 'The load message has an invalid platformLook.' };
  }
  if (p.startPath !== undefined && !isStartPath(p.startPath)) {
    return { error: 'The load message has an invalid startPath.' };
  }
  return {
    id: data.id,
    file: p.file,
    sessionId: p.sessionId,
    device: p.device,
    platformLook: p.platformLook,
    ...(p.startPath !== undefined ? { startPath: p.startPath } : {}),
  };
}

/** A route inside the app: starts with one `/`, no backslashes (0x5c) or control characters. */
export function isStartPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= MAX_PATH &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    ![...value].some(
      (c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f || c.charCodeAt(0) === 0x5c,
    )
  );
}

export function envelope(type: string, payload: unknown): Envelope {
  return { tapframe: 1, type, id: newId(), payload };
}

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Where the runtime sends the app: `/app` + startPath, with `__s` added to the query.
 * Always the runtime origin and always under `/app`.
 */
export function startUrl(runtimeOrigin: string, startPath: string, sessionId: string): string {
  const path = isStartPath(startPath) ? startPath : '/';
  const url = new URL(`/app${path}`, runtimeOrigin);
  if (
    url.origin !== runtimeOrigin ||
    !(url.pathname === '/app' || url.pathname.startsWith('/app/'))
  ) {
    return `${runtimeOrigin}/app/?__s=${sessionId}`;
  }
  url.searchParams.set('__s', sessionId);
  return url.href;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
