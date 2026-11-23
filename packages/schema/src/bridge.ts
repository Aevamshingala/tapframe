import * as z from 'zod';
import { Manifest, PlatformLook } from './manifest.js';

export type Envelope<T extends string, P> = {
  tapframe: 1;
  type: T;
  id: string; // nanoid; replies reuse it
  replyTo?: string;
  payload: P;
};

/** Timeout after which a request with a reply resolves as dismissed/cancelled. */
export const REPLY_TIMEOUT_MS = 60_000;

const Empty = z.object({});
const Path = z.object({ path: z.string() });

/**
 * Session ids name caches and appear in URLs (`__s`), so they are long, random and URL-safe.
 * The player generates them with `crypto.getRandomValues` (SEC-R7).
 */
export const SessionId = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);

/** Request/event payloads, keyed by message type. */
export const MessagePayloads = {
  'runtime.ready': z.object({ runtimeVersion: z.string() }),
  'runtime.load': z.object({
    file: z.instanceof(ArrayBuffer),
    sessionId: SessionId,
    device: z.string(),
    platformLook: PlatformLook,
    startPath: z.string().optional(),
  }),
  'runtime.loaded': z.object({ manifest: Manifest }),
  'runtime.error': z.object({ code: z.string(), message: z.string() }),
  /** New-tab fallback only (SEC-R11): tab → player hello `{}`; player → tab with a MessagePort. */
  'runtime.connect': z.object({ camera: z.boolean().optional() }),
  /** New-tab fallback only: player → tab shell, the demo stopped (the tab closes itself). */
  'runtime.close': Empty,
  'app.started': z.object({ path: z.string(), appBootMs: z.number().optional() }),
  'app.route': Path,
  'system.back': Empty,
  'system.navigate': Path,
  'system.reset': Empty,
  'haptics.impact': z.object({ style: z.enum(['light', 'medium', 'heavy']) }),
  'haptics.notify': z.object({ type: z.enum(['success', 'warning', 'error']) }),
  'notification.show': z.object({
    title: z.string(),
    body: z.string(),
    icon: z.string().optional(),
  }),
  'share.open': z.object({
    title: z.string().optional(),
    text: z.string().optional(),
    url: z.string().optional(),
  }),
  'purchase.sheet': z.object({ productId: z.string(), title: z.string(), price: z.string() }),
  'biometric.prompt': z.object({ reason: z.string() }),
  'camera.capture': z.object({ source: z.enum(['camera', 'library']) }),
  'toast.show': z.object({ text: z.string() }),
  'location.icon': z.object({ active: z.boolean() }),
  'analytics.event': z.object({
    name: z.string(),
    props: z.record(z.string(), z.unknown()).optional(),
  }),
} as const;

/** Reply payloads for the message types that expect a reply. */
export const ReplyPayloads = {
  'share.open': z.object({ action: z.enum(['shared', 'dismissed']) }),
  'purchase.sheet': z.object({ result: z.enum(['purchased', 'cancelled']) }),
  'biometric.prompt': z.object({ success: z.boolean() }),
  'camera.capture': z.object({ ok: z.literal(true) }),
} as const;

const Base = z.object({ tapframe: z.literal(1), id: z.string().min(1) });
const msg = <T extends MessageType>(type: T) =>
  Base.extend({ type: z.literal(type), payload: MessagePayloads[type] });
const reply = <T extends ReplyType>(type: T) =>
  Base.extend({ type: z.literal(type), replyTo: z.string().min(1), payload: ReplyPayloads[type] });

/** Any request or event envelope (no replyTo). */
export const BridgeMessage = z.discriminatedUnion('type', [
  msg('runtime.ready'),
  msg('runtime.load'),
  msg('runtime.loaded'),
  msg('runtime.error'),
  msg('runtime.connect'),
  msg('runtime.close'),
  msg('app.started'),
  msg('app.route'),
  msg('system.back'),
  msg('system.navigate'),
  msg('system.reset'),
  msg('haptics.impact'),
  msg('haptics.notify'),
  msg('notification.show'),
  msg('share.open'),
  msg('purchase.sheet'),
  msg('biometric.prompt'),
  msg('camera.capture'),
  msg('toast.show'),
  msg('location.icon'),
  msg('analytics.event'),
]);
export type BridgeMessage = z.output<typeof BridgeMessage>;

/** A reply envelope: same type as the request, replyTo = the request's id. */
export const BridgeReply = z.discriminatedUnion('type', [
  reply('share.open'),
  reply('purchase.sheet'),
  reply('biometric.prompt'),
  reply('camera.capture'),
]);
export type BridgeReply = z.output<typeof BridgeReply>;

export type MessageType = keyof typeof MessagePayloads;
export type ReplyType = keyof typeof ReplyPayloads;
export type MessagePayload<T extends MessageType> = z.output<(typeof MessagePayloads)[T]>;
export type ReplyPayload<T extends ReplyType> = z.output<(typeof ReplyPayloads)[T]>;

export const MESSAGE_TYPES = Object.keys(MessagePayloads) as MessageType[];

/** Reply used when a request times out (spec: resolve as dismissed or cancelled). */
export const TIMEOUT_REPLIES: { [K in ReplyType]: ReplyPayload<K> } = {
  'share.open': { action: 'dismissed' },
  'purchase.sheet': { result: 'cancelled' },
  'biometric.prompt': { success: false },
  'camera.capture': { ok: true },
};

/**
 * Validates untrusted postMessage data. Returns the parsed envelope, or null when it
 * isn't a valid Tapframe message. Callers still check event.source and event.origin.
 */
export function parseBridgeData(
  data: unknown,
): { kind: 'message'; value: BridgeMessage } | { kind: 'reply'; value: BridgeReply } | null {
  if (typeof data !== 'object' || data === null) return null;
  if ('replyTo' in data && data.replyTo !== undefined) {
    const r = BridgeReply.safeParse(data);
    return r.success ? { kind: 'reply', value: r.data } : null;
  }
  const r = BridgeMessage.safeParse(data);
  return r.success ? { kind: 'message', value: r.data } : null;
}

/** Service worker → app frame message (not a bridge message). */
export const NetworkMissMessage = z.object({
  tapframe: z.literal(1),
  type: z.literal('network.miss'),
  payload: z.object({ url: z.string() }),
});
export type NetworkMissMessage = z.infer<typeof NetworkMissMessage>;
