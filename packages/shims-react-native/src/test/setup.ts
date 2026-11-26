// Test helpers: a mocked `window.__tapframe` and fresh shim modules (each import re-reads the seed and
// options, and bridge-client's log-once state starts empty).
import { vi } from 'vitest';

export type Call = { type: string; payload: Record<string, unknown> };

const g = globalThis as { __tapframe?: unknown; __tapframe_boot?: unknown };

/**
 * Installs `__tapframe` with `manifest`, answering requests from `replies` (by type) or never when
 * the type has no entry. Returns the recorded calls.
 */
export function mockTapframe(
  opts: {
    manifest?: Record<string, unknown>;
    replies?: Record<string, unknown>;
    storage?: Record<string, Record<string, string>>;
  } = {},
): Call[] {
  const calls: Call[] = [];
  g.__tapframe = Object.freeze({
    isDemo: true,
    manifest: { shims: {}, platformLook: 'android', ...opts.manifest },
    send(type: string, payload: Record<string, unknown>) {
      calls.push({ type, payload });
      if (opts.replies && type in opts.replies) return Promise.resolve(opts.replies[type]);
      return new Promise(() => {});
    },
    on: () => () => {},
  });
  if (opts.storage) g.__tapframe_boot = { storage: opts.storage };
  return calls;
}

export function resetGlobals() {
  delete g.__tapframe;
  delete g.__tapframe_boot;
}

/** Imports a shim from scratch. */
export async function load<T = Record<string, unknown>>(id: string): Promise<T> {
  vi.resetModules();
  return (await import(`../shims/${id}.ts`)) as T;
}

/** Manifest `shims` entry for a package. */
export const shim = (shimId: string, options?: Record<string, unknown>) => ({
  shim: shimId,
  ...(options ? { options } : {}),
});
