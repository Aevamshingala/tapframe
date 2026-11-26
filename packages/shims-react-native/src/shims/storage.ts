// `storage` shim → @react-native-async-storage/async-storage: the full default export API, in memory,
// seeded from the `storage` map of seed/storage.json. Each method also takes the optional Node-style
// callback the real module accepts.
import { seedStorage } from '@tapframe/bridge-client';
import { asyncFn, isObject, syncFn } from '../lib/fn.js';
import { keyValueStore } from '../lib/kv.js';

const MODULE = '@react-native-async-storage/async-storage';
const store = keyValueStore(seedStorage('storage'));

type Callback<T> = ((error: Error | null, result?: T) => void) | undefined;
type Pair = [string, string | null];

function done<T>(callback: unknown, result: T): T {
  if (typeof callback === 'function') {
    try {
      (callback as NonNullable<Callback<T>>)(null, result);
    } catch {
      // the app's callback failed
    }
  }
  return result;
}

/** AsyncStorage's merge: a deep merge of JSON objects. */
function deepMerge(base: unknown, patch: unknown): unknown {
  if (!isObject(base) || !isObject(patch) || Array.isArray(base) || Array.isArray(patch)) {
    return patch;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = deepMerge(base[k], v);
  return out;
}

function merge(key: unknown, value: unknown) {
  const current = store.get(key);
  let next = String(value);
  try {
    next = JSON.stringify(deepMerge(current === null ? {} : JSON.parse(current), JSON.parse(next)));
  } catch {
    // not JSON on either side: the new value wins
  }
  store.set(key, next);
}

const pairs = (v: unknown): unknown[][] =>
  Array.isArray(v) ? v.filter((p): p is unknown[] => Array.isArray(p)) : [];
const keys = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const fn = <A extends unknown[], R>(name: string, impl: (...args: A) => R, fallback: R) =>
  asyncFn(MODULE, name, impl, () => fallback);

const AsyncStorage = {
  getItem: fn(
    'getItem',
    (key: string, cb?: Callback<string | null>) => done(cb, store.get(key)),
    null,
  ),
  setItem: fn(
    'setItem',
    (key: string, value: string, cb?: Callback<void>) => {
      store.set(key, value);
      done(cb, undefined);
    },
    undefined,
  ),
  removeItem: fn(
    'removeItem',
    (key: string, cb?: Callback<void>) => {
      store.remove(key);
      done(cb, undefined);
    },
    undefined,
  ),
  mergeItem: fn(
    'mergeItem',
    (key: string, value: string, cb?: Callback<void>) => {
      merge(key, value);
      done(cb, undefined);
    },
    undefined,
  ),
  clear: fn(
    'clear',
    (cb?: Callback<void>) => {
      store.clear();
      done(cb, undefined);
    },
    undefined,
  ),
  getAllKeys: fn('getAllKeys', (cb?: Callback<readonly string[]>) => done(cb, store.keys()), []),
  flushGetRequests: syncFn(
    MODULE,
    'flushGetRequests',
    () => undefined,
    () => undefined,
  ),
  multiGet: fn(
    'multiGet',
    (list: readonly string[], cb?: Callback<readonly Pair[]>) =>
      done(
        cb,
        keys(list).map((k): Pair => [String(k), store.get(k)]),
      ),
    [] as readonly Pair[],
  ),
  multiSet: fn(
    'multiSet',
    (list: [string, string][], cb?: Callback<void>) => {
      for (const [k, v] of pairs(list)) store.set(k, v);
      done(cb, undefined);
    },
    undefined,
  ),
  multiRemove: fn(
    'multiRemove',
    (list: readonly string[], cb?: Callback<void>) => {
      for (const k of keys(list)) store.remove(k);
      done(cb, undefined);
    },
    undefined,
  ),
  multiMerge: fn(
    'multiMerge',
    (list: [string, string][], cb?: Callback<void>) => {
      for (const [k, v] of pairs(list)) merge(k, v);
      done(cb, undefined);
    },
    undefined,
  ),
};

/** `useAsyncStorage(key)`: the item methods bound to one key. */
export const useAsyncStorage = syncFn(
  MODULE,
  'useAsyncStorage',
  (key: string) => ({
    getItem: (cb?: Callback<string | null>) => AsyncStorage.getItem(key, cb),
    setItem: (value: string, cb?: Callback<void>) => AsyncStorage.setItem(key, value, cb),
    mergeItem: (value: string, cb?: Callback<void>) => AsyncStorage.mergeItem(key, value, cb),
    removeItem: (cb?: Callback<void>) => AsyncStorage.removeItem(key, cb),
  }),
  () => ({
    getItem: () => Promise.resolve(null),
    setItem: () => Promise.resolve(),
    mergeItem: () => Promise.resolve(),
    removeItem: () => Promise.resolve(),
  }),
);

export default AsyncStorage;
