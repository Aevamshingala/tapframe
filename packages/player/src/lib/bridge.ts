// Bridge messages on the player side (spec › Bridge messages). Hand-written checks keep zod out of
// player.js; `bridge.test.ts` checks they agree with @tapframe/schema.

export type Envelope = {
  tapframe: 1;
  type: string;
  id: string;
  replyTo?: string;
  payload: unknown;
};
export type Incoming = { type: string; id: string; payload: Record<string, unknown> };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string';
const optStr = (v: unknown) => v === undefined || typeof v === 'string';
const oneOf = (v: unknown, values: readonly string[]) =>
  typeof v === 'string' && values.includes(v);

/** Payload checks for every message the player receives (runtime → player and client → player). */
export const PAYLOAD_CHECKS: Record<string, (p: Obj) => boolean> = {
  'runtime.ready': (p) => str(p.runtimeVersion),
  'runtime.loaded': (p) => isObj(p.manifest),
  'runtime.error': (p) => str(p.code) && str(p.message),
  'runtime.connect': (p) => p.camera === undefined || typeof p.camera === 'boolean',
  'app.started': (p) =>
    str(p.path) && (p.appBootMs === undefined || typeof p.appBootMs === 'number'),
  'app.route': (p) => str(p.path),
  'haptics.impact': (p) => oneOf(p.style, ['light', 'medium', 'heavy']),
  'haptics.notify': (p) => oneOf(p.type, ['success', 'warning', 'error']),
  'notification.show': (p) => str(p.title) && str(p.body) && optStr(p.icon),
  'share.open': (p) => optStr(p.title) && optStr(p.text) && optStr(p.url),
  'purchase.sheet': (p) => str(p.productId) && str(p.title) && str(p.price),
  'biometric.prompt': (p) => str(p.reason),
  'camera.capture': (p) => oneOf(p.source, ['camera', 'library']),
  'toast.show': (p) => str(p.text),
  'location.icon': (p) => typeof p.active === 'boolean',
  'analytics.event': (p) => str(p.name) && (p.props === undefined || isObj(p.props)),
};

/**
 * Accepts a `message` event only when it comes from `expectedSource` (our iframe's window, or the
 * popup we opened, for its `runtime.connect` only) at `runtimeOrigin`, and `parseIncoming` accepts
 * its data. Everything else → null (ignored).
 */
export function acceptMessage(
  e: { source: unknown; origin: string; data: unknown },
  expectedSource: unknown,
  runtimeOrigin: string,
): Incoming | null {
  if (!expectedSource || e.source !== expectedSource || e.origin !== runtimeOrigin) return null;
  return parseIncoming(e.data);
}

/**
 * A Tapframe request or event (not a reply) with a valid payload for its type, else null. Used
 * directly for the new-tab MessagePort, whose only other end is the tab shell (SEC-R11).
 */
export function parseIncoming(d: unknown): Incoming | null {
  if (!isObj(d) || d.tapframe !== 1 || !str(d.type) || !str(d.id) || d.id === '') return null;
  if ('replyTo' in d) return null;
  const check = PAYLOAD_CHECKS[d.type as string];
  if (!check || !isObj(d.payload) || !check(d.payload)) return null;
  return { type: d.type as string, id: d.id as string, payload: d.payload };
}

export function newId(): string {
  return hex(12);
}

/** Session ids for `runtime.load`: 32 hex chars from `crypto.getRandomValues` (SEC-R7). */
export function newSessionId(): string {
  return hex(16);
}

function hex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function envelope(type: string, payload: unknown): Envelope {
  return { tapframe: 1, type, id: newId(), payload };
}

/** A reply has the request's type, its own id, and `replyTo` = the request's id. */
export function replyTo(request: Incoming, payload: unknown): Envelope {
  return { tapframe: 1, type: request.type, id: newId(), replyTo: request.id, payload };
}

/** Manifest fields the player uses, read defensively (it came through postMessage). */
export type ManifestInfo = {
  name: string;
  device?: string;
  look: 'android' | 'ios';
  startPath: string;
  maxMinutes: number;
  statusBar: { style: 'dark-content' | 'light-content'; background: string };
};

export function manifestInfo(m: Obj): ManifestInfo {
  const device = isObj(m.device) && str(m.device.preset) ? (m.device.preset as string) : undefined;
  const sb = isObj(m.statusBar) ? m.statusBar : {};
  const minutes = isObj(m.session) ? Number(m.session.maxMinutes) : NaN;
  return {
    name: str(m.name) ? (m.name as string).slice(0, 80) : 'Demo',
    ...(device ? { device } : {}),
    look: m.platformLook === 'ios' ? 'ios' : 'android',
    startPath: str(m.startPath) ? (m.startPath as string) : '/',
    maxMinutes: Number.isInteger(minutes) && minutes >= 1 && minutes <= 60 ? minutes : 10,
    statusBar: {
      style: sb.style === 'light-content' ? 'light-content' : 'dark-content',
      background: str(sb.background) ? (sb.background as string) : '#ffffff',
    },
  };
}
