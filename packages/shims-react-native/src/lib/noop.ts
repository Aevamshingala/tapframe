// The generic `noop` shim (spec › Shims): a Proxy module where every export is a function. Names
// ending in `Async` return a resolved Promise (of undefined); all others return undefined, so used as
// a component they render nothing. One file stands in for every no-op package, so calls log as
// `[tapframe] noop.<name>`.
import { logOnce } from '@tapframe/bridge-client';

/**
 * Keys answered with `undefined` instead of a function: `then` (or `await import()` would treat the
 * module as a Promise) and the statics React reads from a component type.
 */
const NOT_EXPORTS = new Set([
  'then',
  '$$typeof',
  'defaultProps',
  'propTypes',
  'contextType',
  'contextTypes',
  'childContextTypes',
  'getDerivedStateFromProps',
  'getDerivedStateFromError',
  'displayName',
  'toJSON',
]);

export function createNoopModule(): Record<string, unknown> {
  const exports = new Map<string, () => unknown>();
  const exportFor = (name: string) => {
    let fn = exports.get(name);
    if (!fn) {
      fn = name.endsWith('Async')
        ? () => (logOnce('noop', name), Promise.resolve(undefined))
        : () => void logOnce('noop', name);
      exports.set(name, fn);
    }
    return fn;
  };
  // A function target, so the module itself also works as a default-imported component or function.
  const target = function noop() {
    return undefined;
  };
  const mod = new Proxy(target, {
    get(t, prop) {
      // Function members (call, apply, bind, toString, prototype, name, length) stay real.
      if (typeof prop === 'symbol' || prop in t) return Reflect.get(t, prop);
      // `import * as X` and default imports go through Metro's / Babel's interop helpers.
      if (prop === '__esModule') return true;
      if (prop === 'default') return mod;
      if (NOT_EXPORTS.has(prop)) return undefined;
      return exportFor(prop);
    },
  }) as unknown as Record<string, unknown>;
  return mod;
}
