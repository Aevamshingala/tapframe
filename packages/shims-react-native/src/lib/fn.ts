// Every shim export goes through these wrappers (spec › Shims): the first call logs
// `[tapframe] <module>.<fn>`, and a shim never throws or rejects; it returns `fallback()` instead.
import { logOnce } from '@tapframe/bridge-client';

export function asyncFn<A extends unknown[], R>(
  module: string,
  name: string,
  impl: (...args: A) => R | Promise<R>,
  fallback: () => R,
): (...args: A) => Promise<R> {
  return async (...args) => {
    logOnce(module, name);
    try {
      return await impl(...args);
    } catch {
      return fallback();
    }
  };
}

export function syncFn<A extends unknown[], R>(
  module: string,
  name: string,
  impl: (...args: A) => R,
  fallback: () => R,
): (...args: A) => R {
  return (...args) => {
    logOnce(module, name);
    try {
      return impl(...args);
    } catch {
      return fallback();
    }
  };
}

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null;

export const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** A listener subscription: `{ remove() }`, as Expo modules return. */
export function subscription<T>(set: Set<T>, listener: T): { remove(): void } {
  if (typeof listener === 'function') set.add(listener);
  return { remove: () => void set.delete(listener) };
}

/** Calls each listener; one listener's error doesn't stop the others. */
export function notify<A extends unknown[]>(set: Iterable<(...args: A) => unknown>, ...args: A) {
  for (const fn of [...set]) {
    try {
      fn(...args);
    } catch {
      // the app's listener failed; keep going
    }
  }
}
