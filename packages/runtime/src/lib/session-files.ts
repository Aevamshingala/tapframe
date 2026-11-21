// What the worker stores for a session (Session flow step 6) and what it serves from it.
// Pure: the worker does the Cache Storage calls.
import type { Manifest, NetworkPolicy, PlatformLook } from '@tapframe/schema';
import { harOrigins } from './har.js';
import { appCacheKey, seedFileCacheKey } from './routing.js';

export type Timings = {
  /** Unzip + validation + hash check in runtime.js. */
  unzipHashMs: number;
  /** Writing the files to Cache Storage in the worker. */
  cacheWriteMs: number;
};

/** Contents of `window.__tapframe_boot` (served as `/__tapframe/session.js`). */
export type SessionBoot = {
  sessionId: string;
  manifest: Manifest;
  storage: {
    localStorage?: Record<string, string>;
    storage?: Record<string, string>;
    secureStorage?: Record<string, string>;
  };
  device: string;
  platformLook: PlatformLook;
  /** Origin that sent `runtime.load` (`*` if opaque): client.js talks only to it (SEC-R5). */
  playerOrigin: string;
  /** First-load breakdown (informational, decision 6). */
  timings: Timings;
};

/** Network settings the worker needs per session, computed once when the session is stored. */
export type SessionNet = {
  policy: NetworkPolicy;
  liveHosts: string[];
  ignoreParams: string[];
  harOrigins: string[];
};

export type CacheWrite = { key: string; path: string; bytes: Uint8Array; contentType: string };

export type SessionPlan = {
  writes: CacheWrite[];
  storage: SessionBoot['storage'];
  /** Raw HAR (parsed lazily by the worker when the first cross-origin request arrives). */
  har: unknown;
  net: SessionNet;
};

/** Internal cache keys. `/__seed/<sessionId>/` is never routed, so the app can't fetch them. */
export function internalKey(
  runtimeOrigin: string,
  sessionId: string,
  name: 'boot.json' | 'net.json' | 'network.har',
): string {
  return `${runtimeOrigin}/__seed/${sessionId}/${name}`;
}

/**
 * Decides which files go into the session cache: `app/**` and `seed/files/**`. The storage
 * seed and the HAR are parsed; anything else (poster, unknown top-level files) is not served.
 */
export function planSession(
  runtimeOrigin: string,
  manifest: Manifest,
  files: ReadonlyMap<string, Uint8Array>,
): SessionPlan {
  const writes: CacheWrite[] = [];
  for (const [path, bytes] of files) {
    if (path.startsWith('app/')) {
      writes.push({
        key: appCacheKey(runtimeOrigin, path),
        path,
        bytes,
        contentType: contentType(path),
      });
    } else if (path.startsWith('seed/files/')) {
      writes.push({
        key: seedFileCacheKey(runtimeOrigin, path),
        path,
        bytes,
        contentType: contentType(path),
      });
    }
  }

  const storagePath = manifest.seed.storage;
  const harPath = manifest.seed.network;
  const storage = parseStorage(storagePath ? files.get(storagePath) : undefined);
  const har = harPath ? parseJsonOrNull(files.get(harPath)) : null;
  // `live` ignores the HAR completely (M1.2-a), so its origins never reach the CSP either.
  const net: SessionNet = {
    policy: manifest.seed.networkPolicy,
    liveHosts: manifest.seed.liveHosts,
    ignoreParams: manifest.seed.ignoreParams,
    harOrigins: manifest.seed.networkPolicy === 'live' ? [] : harOrigins(har),
  };
  return { writes, storage, har: manifest.seed.networkPolicy === 'live' ? null : har, net };
}

/** The session.js tag exactly as the build injects it (`core.CLIENT_SCRIPTS`). */
export const SESSION_SCRIPT_TAG = '<script src="/__tapframe/session.js"></script>';

/**
 * Gives the session.js tag in the app HTML a per-session URL (`?s=<sessionId>`). WebKit reuses a
 * response for the same URL across frames loading at the same time (even with `no-store`), so two
 * demos on one page got the same boot data. The worker still picks the session by client id;
 * the parameter only makes the URL unique. Session ids are `[A-Za-z0-9_-]`, safe in an attribute.
 */
export function bindSessionScript(html: string, sessionId: string): string {
  return html
    .split(SESSION_SCRIPT_TAG)
    .join(`<script src="/__tapframe/session.js?s=${sessionId}"></script>`);
}

/** `window.__tapframe_boot = {...};` The value is JSON, so it can't break out of the expression. */
export function sessionScript(boot: SessionBoot): string {
  return `window.__tapframe_boot = ${JSON.stringify(boot)};\n`;
}

/** `seed/storage.json`: keep only string → string maps under the three known keys. */
export function parseStorage(bytes: Uint8Array | undefined): SessionBoot['storage'] {
  const value = parseJsonOrNull(bytes);
  const out: SessionBoot['storage'] = {};
  if (typeof value !== 'object' || value === null) return out;
  for (const key of ['localStorage', 'storage', 'secureStorage'] as const) {
    const map = (value as Record<string, unknown>)[key];
    if (typeof map !== 'object' || map === null || Array.isArray(map)) continue;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(map)) if (typeof v === 'string') clean[k] = v;
    out[key] = clean;
  }
  return out;
}

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  map: 'application/json',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  wasm: 'application/wasm',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
};

export function contentType(path: string): string {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return (path.includes('.') && TYPES[ext]) || 'application/octet-stream';
}

export function isHtml(contentTypeHeader: string | null): boolean {
  return (contentTypeHeader ?? '').toLowerCase().startsWith('text/html');
}

function parseJsonOrNull(bytes: Uint8Array | undefined): unknown {
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
