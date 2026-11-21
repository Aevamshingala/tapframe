// client.js responsibility 2: storage isolation (SEC-R1).
//
// localStorage, sessionStorage and cookies live in memory only, so the app's data never reaches the
// shared runtime origin's storage. IndexedDB keeps working (apps need it) under a per-session name
// prefix, and the session's databases are deleted when its page goes away.
//
// This is NOT a security boundary. Every demo runs on the same origin, so a demo that wants to can
// reach another demo's frame (`parent.frames`) or the real APIs from a fresh realm (worker, popup).
// It keeps honest demos apart and keeps nothing on the shared origin after a demo ends.
import { dbPrefix } from '../lib/idb-names.js';

/** In-memory `Storage`, including `storage.key = value` / `storage.key` / `Object.keys(storage)`. */
export function memoryStorage(seed: Record<string, string> = {}): Storage {
  const m = new Map<string, string>(Object.entries(seed).map(([k, v]) => [k, String(v)]));
  const api = {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(String(k)) ?? null,
    setItem: (k: string, v: string) => void m.set(String(k), String(v)),
    removeItem: (k: string) => void m.delete(String(k)),
    clear: () => m.clear(),
  };
  return new Proxy(api, {
    get: (t, p) => (typeof p === 'symbol' || p in t ? Reflect.get(t, p) : m.get(p)),
    set: (t, p, v) => {
      if (typeof p === 'string' && !(p in t)) m.set(p, String(v));
      return true;
    },
    has: (t, p) => p in t || (typeof p === 'string' && m.has(p)),
    deleteProperty: (_t, p) => (typeof p === 'string' && m.delete(p), true),
    ownKeys: () => [...m.keys()],
    getOwnPropertyDescriptor: (_t, p) =>
      typeof p === 'string' && m.has(p)
        ? { value: m.get(p), writable: true, enumerable: true, configurable: true }
        : undefined,
  }) as unknown as Storage;
}

/** In-memory `document.cookie`: one jar per page, no path/domain scoping, honours expiry. */
export function cookieJar(now: () => number = Date.now) {
  const m = new Map<string, string>();
  return {
    get: () => [...m].map(([k, v]) => (k ? `${k}=${v}` : v)).join('; '),
    set(raw: string) {
      const [pair = '', ...attrs] = String(raw).split(';');
      const eq = pair.indexOf('=');
      const name = eq < 0 ? '' : pair.slice(0, eq).trim();
      const value = (eq < 0 ? pair : pair.slice(eq + 1)).trim();
      if (!name && !value) return;
      let expired = false;
      for (const attr of attrs) {
        const [k = '', v = ''] = attr.split('=').map((s) => s.trim());
        if (/^max-age$/i.test(k) && Number(v) <= 0) expired = true;
        if (/^expires$/i.test(k) && Date.parse(v) <= now()) expired = true;
      }
      if (expired) m.delete(name);
      else m.set(name, value);
    },
  };
}

/** Replaces localStorage, sessionStorage, document.cookie and cookieStore in `win`'s realm. */
export function installWebStorage(win: Window, localSeed?: Record<string, string>): void {
  const define = (o: object, name: string, value: unknown) =>
    Object.defineProperty(o, name, { value, configurable: true, enumerable: true });
  define(win, 'localStorage', memoryStorage(localSeed));
  define(win, 'sessionStorage', memoryStorage());

  // The prototype accessor, not just `document`, so `Document.prototype.cookie` can't reach the real jar.
  const jar = cookieJar();
  const w = win as unknown as Record<string, { prototype: object } | undefined>;
  for (const proto of [w.Document?.prototype, w.HTMLDocument?.prototype]) {
    if (proto && Object.prototype.hasOwnProperty.call(proto, 'cookie')) {
      Object.defineProperty(proto, 'cookie', {
        get: jar.get,
        set: jar.set,
        configurable: true,
        enumerable: true,
      });
    }
  }
  // Cookie Store API would write the real jar: remove it so apps fall back to document.cookie.
  delete (win as unknown as Record<string, unknown>).cookieStore;
  if ('cookieStore' in win) define(win, 'cookieStore', undefined);
}

export type IdbIsolation = {
  /** Closes the page's connections and deletes this session's databases. */
  cleanup(): Promise<void>;
};

/**
 * Namespaces IndexedDB in `win`'s realm: `open`, `deleteDatabase` and `databases` on
 * `IDBFactory.prototype` add or filter the session prefix; `IDBDatabase#name` hides it.
 */
export function installIndexedDB(win: Window, sessionId: string): IdbIsolation {
  const w = win as unknown as {
    indexedDB?: IDBFactory;
    IDBFactory?: { prototype: IDBFactory };
    IDBDatabase?: { prototype: IDBDatabase };
  };
  const factory = w.indexedDB;
  const F = w.IDBFactory?.prototype;
  if (!factory || !F) return { cleanup: async () => undefined };

  const prefix = dbPrefix(sessionId);
  const { open, deleteDatabase } = F;
  const databases = typeof F.databases === 'function' ? F.databases : undefined;
  const connections = new Set<IDBDatabase>();
  const names = new Set<string>();

  F.open = function (this: IDBFactory, name: string, version?: number) {
    const full = prefix + String(name);
    names.add(full);
    const req = arguments.length > 1 ? open.call(this, full, version) : open.call(this, full);
    req.addEventListener('success', () => connections.add(req.result));
    return req;
  };
  F.deleteDatabase = function (this: IDBFactory, name: string) {
    return deleteDatabase.call(this, prefix + String(name));
  };
  if (databases) {
    F.databases = async function (this: IDBFactory) {
      return (await databases.call(this))
        .filter((d) => d.name?.startsWith(prefix))
        .map((d) => ({ ...d, name: d.name!.slice(prefix.length) }));
    };
  }
  const nameDesc =
    w.IDBDatabase && Object.getOwnPropertyDescriptor(w.IDBDatabase.prototype, 'name');
  if (nameDesc?.get) {
    const get = nameDesc.get;
    Object.defineProperty(w.IDBDatabase!.prototype, 'name', {
      ...nameDesc,
      get(this: IDBDatabase) {
        const n = get.call(this) as string;
        return n.startsWith(prefix) ? n.slice(prefix.length) : n;
      },
    });
  }

  return {
    async cleanup() {
      for (const db of connections) db.close();
      connections.clear();
      const all = new Set(names);
      if (databases) {
        try {
          for (const d of await databases.call(factory)) {
            if (d.name?.startsWith(prefix)) all.add(d.name);
          }
        } catch {
          // fall back to the names this page opened
        }
      }
      await Promise.all(
        [...all].map(
          (n) =>
            new Promise<void>((resolve) => {
              const req = deleteDatabase.call(factory, n);
              // `blocked`: another connection is still open; the delete runs once it closes.
              req.onsuccess = req.onerror = req.onblocked = () => resolve();
            }),
        ),
      );
    },
  };
}
