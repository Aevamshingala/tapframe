// client.js responsibility 1: `window.__tapframe.send` / `on` (spec › Bridge messages).
// Hand-written so client.js stays free of zod; `bridge.test.ts` checks it agrees with the schema.
import { newId } from '../lib/messages.js';

export const REPLY_TIMEOUT_MS = 60_000;

/** What a request resolves to when the player doesn't answer in 60 s. Only these types get a reply. */
export const TIMEOUT_REPLIES: Readonly<Record<string, unknown>> = {
  'share.open': { action: 'dismissed' },
  'purchase.sheet': { result: 'cancelled' },
  'biometric.prompt': { success: false },
  'camera.capture': { ok: true },
};

type Handler = (payload: unknown) => void;

export type Bridge = {
  send(type: string, payload?: unknown): Promise<unknown>;
  on(type: string, fn: Handler): () => void;
  /** Handles one `message` event; exported for tests. */
  receive(e: MessageEvent): void;
};

/**
 * `target` is the parent window (the player, or the tab shell in the new-tab fallback). Messages go only to
 * `targetOrigin` (the origin that loaded this session, SEC-R5) and are accepted only from `target`
 * at that origin. Incoming requests must be `system.*`; replies are matched only by `replyTo`.
 */
export function createBridge(
  target: Window | null,
  targetOrigin: string,
  timeoutMs = REPLY_TIMEOUT_MS,
): Bridge {
  const pending = new Map<string, (payload: unknown) => void>();
  const handlers = new Map<string, Set<Handler>>();

  return {
    send(type, payload = {}) {
      const id = newId();
      try {
        target?.postMessage({ tapframe: 1, type, id, payload }, targetOrigin);
      } catch {
        // payload not cloneable or no target: behave as if the player didn't answer
      }
      if (!(type in TIMEOUT_REPLIES)) return Promise.resolve(undefined);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          resolve(TIMEOUT_REPLIES[type]);
        }, timeoutMs);
        pending.set(id, (reply) => {
          clearTimeout(timer);
          resolve(reply);
        });
      });
    },

    on(type, fn) {
      let set = handlers.get(type);
      if (!set) handlers.set(type, (set = new Set()));
      set.add(fn);
      return () => set.delete(fn);
    },

    receive(e) {
      if (!target || e.source !== target) return;
      if (targetOrigin !== '*' && e.origin !== targetOrigin) return;
      const d = e.data as Record<string, unknown> | null;
      if (typeof d !== 'object' || d === null || d.tapframe !== 1) return;
      if (typeof d.type !== 'string' || typeof d.id !== 'string' || d.id === '') return;
      if (typeof d.replyTo === 'string') {
        const resolve = pending.get(d.replyTo);
        pending.delete(d.replyTo);
        resolve?.(d.payload);
        return;
      }
      if (!d.type.startsWith('system.')) return;
      for (const fn of handlers.get(d.type) ?? []) {
        try {
          fn(d.payload);
        } catch {
          // a handler error must not stop the others
        }
      }
    },
  };
}
