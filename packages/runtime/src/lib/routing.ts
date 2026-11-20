// The service worker's routing table (spec › Runtime origin › Service worker) as a pure decision.

export type RouteRequest = {
  url: string;
  method: string;
  /** `Request.mode`; `'navigate'` for navigations. */
  mode: string;
  /** `Request.destination`, e.g. `'image'`. */
  destination: string;
  /** The `Accept` header, if any. */
  accept?: string | null;
};

export type Route =
  /** Runtime files: network, cached by runtime version. */
  | { kind: 'runtime-asset' }
  /** Navigation without a session: serve `runtime.html`. */
  | { kind: 'runtime-html' }
  /** Generated `window.__tapframe_boot` script. */
  | { kind: 'session-js' }
  /** Cache match in `tapframe-<sessionId>`; miss → 404. */
  | { kind: 'seed-file'; cacheKey: string }
  /** Cache match in `tapframe-<sessionId>`; miss → `fallbackKey` when set (SPA fallback), else 404. */
  | { kind: 'app'; cacheKey: string; fallbackKey?: string }
  /** Cross-origin image, font or stylesheet: straight to the network. */
  | { kind: 'network' }
  /** Other cross-origin requests: HAR replay. */
  | { kind: 'har' }
  | { kind: 'not-found' };

const RUNTIME_FILES = new Set(['/runtime.html', '/runtime.js', '/__tapframe/client.js']);
const RUNTIME_PREFIXES = ['/__tapframe/fonts/', '/__tapframe/samples/'];
const NETWORK_DESTINATIONS = new Set(['image', 'font', 'style']);
const SEED_PREFIX = '/__seed/files/';

/**
 * Decides how the worker answers a request. `hasSession` says whether the request's client
 * (or, for a navigation, its `__s` parameter) maps to a live session.
 */
export function routeRequest(req: RouteRequest, runtimeOrigin: string, hasSession: boolean): Route {
  const url = new URL(req.url);
  const get = req.method.toUpperCase() === 'GET';
  const navigation = req.mode === 'navigate';
  const sameOrigin = url.origin === runtimeOrigin;

  if (sameOrigin && get && isRuntimeFile(url.pathname)) return { kind: 'runtime-asset' };

  if (!hasSession) return navigation ? { kind: 'runtime-html' } : { kind: 'not-found' };

  if (!sameOrigin) {
    return get && NETWORK_DESTINATIONS.has(req.destination) ? { kind: 'network' } : { kind: 'har' };
  }
  if (!get) return { kind: 'not-found' };

  if (url.pathname === '/__tapframe/session.js') return { kind: 'session-js' };
  if (url.pathname.startsWith(SEED_PREFIX)) {
    return { kind: 'seed-file', cacheKey: url.origin + url.pathname };
  }
  if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
    const wantsHtml = navigation || (req.accept ?? '').includes('text/html');
    return {
      kind: 'app',
      cacheKey: url.origin + url.pathname,
      ...(wantsHtml ? { fallbackKey: `${url.origin}/app/index.html` } : {}),
    };
  }
  return { kind: 'not-found' };
}

/** Cache key the worker writes for a zip entry under `app/` (e.g. `app/_expo/a b.js`). */
export function appCacheKey(runtimeOrigin: string, zipPath: string): string {
  if (!zipPath.startsWith('app/')) throw new Error(`not an app path: ${zipPath}`);
  return new URL(`/${zipPath}`, runtimeOrigin).href;
}

/** Cache key the worker writes for a zip entry under `seed/files/`. */
export function seedFileCacheKey(runtimeOrigin: string, zipPath: string): string {
  if (!zipPath.startsWith('seed/files/')) throw new Error(`not a seed file path: ${zipPath}`);
  return new URL(SEED_PREFIX + zipPath.slice('seed/files/'.length), runtimeOrigin).href;
}

function isRuntimeFile(pathname: string): boolean {
  return RUNTIME_FILES.has(pathname) || RUNTIME_PREFIXES.some((p) => pathname.startsWith(p));
}
