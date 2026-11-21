// sw.js: session storage, routing, session.js, HTML CSP and HAR replay (spec › Runtime origin).
// Decisions live in ./lib (pure, unit tested); this file only does Cache Storage and fetch.
/// <reference lib="webworker" />
import type { Manifest, PlatformLook } from '@tapframe/schema';
import { buildCsp, connectSources } from './lib/csp.js';
import {
  harKey,
  indexHar,
  MISS_BODY,
  planRequest,
  sha256Hex,
  takeReplay,
  BODY_METHODS,
  type HarIndex,
  type RecordedResponse,
  type ReplayCounters,
} from './lib/har.js';
import { dbSession, staleDatabases } from './lib/idb-names.js';
import { SESSION_ID } from './lib/messages.js';
import { routeRequest } from './lib/routing.js';
import {
  expiredSessions,
  parseSessionMap,
  pruneSessionMap,
  resolveSession,
  serializeSessionMap,
  type SessionMap,
  type SessionRecord,
} from './lib/session-map.js';
import {
  internalKey,
  bindSessionScript,
  isHtml,
  planSession,
  sessionScript,
  type SessionBoot,
  type SessionNet,
} from './lib/session-files.js';

declare const self: ServiceWorkerGlobalScope;

const ORIGIN = self.location.origin;
const META = 'tapframe-meta';
const MAP_KEY = `${ORIGIN}/__tapframe-meta/map`;
const SESSIONS_KEY = `${ORIGIN}/__tapframe-meta/sessions`;
const cacheName = (sessionId: string) => `tapframe-${sessionId}`;

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// ---------- meta state (persisted; the browser may stop this worker at any time) ----------

let state: Promise<{ map: SessionMap; records: SessionRecord[] }> | undefined;
let lock: Promise<unknown> = Promise.resolve();

function loadState() {
  state ??= (async () => {
    const meta = await caches.open(META);
    const map = parseSessionMap(await (await meta.match(MAP_KEY))?.text());
    let records: SessionRecord[] = [];
    try {
      const value: unknown = JSON.parse((await (await meta.match(SESSIONS_KEY))?.text()) ?? '[]');
      if (Array.isArray(value)) {
        records = value.filter(
          (r): r is SessionRecord =>
            typeof r?.sessionId === 'string' &&
            SESSION_ID.test(r.sessionId) &&
            typeof r.createdAt === 'number',
        );
      }
    } catch {
      // start empty
    }
    return { map, records };
  })();
  return state;
}

/** Runs meta updates one at a time and persists the result. */
function updateState(
  fn: (s: { map: SessionMap; records: SessionRecord[] }) => {
    map: SessionMap;
    records: SessionRecord[];
  },
) {
  const run = lock.then(async () => {
    const next = fn(await loadState());
    state = Promise.resolve(next);
    const meta = await caches.open(META);
    await meta.put(MAP_KEY, new Response(serializeSessionMap(next.map)));
    await meta.put(SESSIONS_KEY, new Response(JSON.stringify(next.records)));
    return next;
  });
  lock = run.catch(() => undefined);
  return run;
}

const known = (records: SessionRecord[]) => new Set(records.map((r) => r.sessionId));

// ---------- messages from the runtime page ----------

type StoreMessage = {
  type: 'session.files';
  sessionId: string;
  manifest: Manifest;
  files: Record<string, ArrayBuffer>;
  device: string;
  platformLook: PlatformLook;
  playerOrigin: string;
  unzipHashMs: number;
};

self.addEventListener('message', (e) => {
  const data = e.data as { type?: string } | null;
  const port = e.ports[0];
  const reply = (value: unknown) => port?.postMessage(value);
  if (data?.type === 'claim') {
    e.waitUntil(self.clients.claim());
  } else if (data?.type === 'cleanup') {
    e.waitUntil(
      cleanup().then(
        () => reply({ ok: true }),
        (err) => reply({ ok: false, error: String(err) }),
      ),
    );
  } else if (data?.type === 'session.ended') {
    e.waitUntil(endSession(e.source));
  } else if (data?.type === 'session.files') {
    e.waitUntil(
      storeSession(e.source, data as StoreMessage).then(reply, (err) =>
        reply({ ok: false, error: String(err) }),
      ),
    );
  }
});

async function storeSession(source: ExtendableMessageEvent['source'], msg: StoreMessage) {
  // Only the runtime page may create sessions (SEC-R6); never overwrite an existing one.
  if (!(source instanceof WindowClient) || new URL(source.url).pathname !== '/runtime.html') {
    return { ok: false, error: 'forbidden' };
  }
  if (typeof msg.sessionId !== 'string' || !SESSION_ID.test(msg.sessionId)) {
    return { ok: false, error: 'invalid session id' };
  }
  const { records } = await loadState();
  if (
    writing.has(msg.sessionId) ||
    known(records).has(msg.sessionId) ||
    (await caches.has(cacheName(msg.sessionId)))
  ) {
    return { ok: false, error: 'session exists' };
  }
  writing.add(msg.sessionId);
  try {
    return await writeSession(msg);
  } finally {
    writing.delete(msg.sessionId);
  }
}

async function writeSession(msg: StoreMessage) {
  const started = performance.now();
  const files = new Map(Object.entries(msg.files ?? {}).map(([p, b]) => [p, new Uint8Array(b)]));
  const plan = planSession(ORIGIN, msg.manifest, files);
  const cache = await caches.open(cacheName(msg.sessionId));
  try {
    for (const w of plan.writes) {
      await cache.put(
        w.key,
        new Response(w.bytes as Uint8Array<ArrayBuffer>, {
          headers: { 'content-type': w.contentType },
        }),
      );
    }
    const boot: SessionBoot = {
      sessionId: msg.sessionId,
      manifest: msg.manifest,
      storage: plan.storage,
      device: msg.device,
      platformLook: msg.platformLook,
      playerOrigin: typeof msg.playerOrigin === 'string' ? msg.playerOrigin : '*',
      timings: {
        unzipHashMs: msg.unzipHashMs,
        cacheWriteMs: Math.round(performance.now() - started),
      },
    };
    await cache.put(
      internalKey(ORIGIN, msg.sessionId, 'boot.json'),
      new Response(JSON.stringify(boot)),
    );
    await cache.put(
      internalKey(ORIGIN, msg.sessionId, 'net.json'),
      new Response(JSON.stringify(plan.net)),
    );
    if (plan.har) {
      await cache.put(
        internalKey(ORIGIN, msg.sessionId, 'network.har'),
        new Response(JSON.stringify(plan.har)),
      );
    }
  } catch (err) {
    await caches.delete(cacheName(msg.sessionId));
    throw err;
  }
  // Recorded last: a half-written session is never served.
  await updateState((s) => ({
    map: s.map,
    records: [...s.records, { sessionId: msg.sessionId, createdAt: Date.now() }],
  }));
  return { ok: true, cacheWriteMs: Math.round(performance.now() - started) };
}

/**
 * Sessions being written right now. Their record is added last, so until then cleanup would
 * see their cache as an orphan; it must skip them (two demos starting at once raced here).
 */
const writing = new Set<string>();

/**
 * Deletes sessions older than 2 h, any `tapframe-*` cache without a record that isn't being
 * written, and the IndexedDB databases of sessions with no open page (SEC-R1 backstop for pages
 * that closed without running client.js's own cleanup).
 */
async function cleanup() {
  const now = Date.now();
  const next = await updateState((s) => {
    const expired = new Set(expiredSessions(s.records, now));
    const records = s.records.filter((r) => !expired.has(r.sessionId));
    return { map: pruneSessionMap(s.map, known(records)), records };
  });
  const keep = known(next.records);
  for (const name of await caches.keys()) {
    if (name === META || !name.startsWith('tapframe-')) continue;
    const id = name.slice('tapframe-'.length);
    if (!keep.has(id) && !writing.has(id)) {
      await caches.delete(name);
      nets.delete(id);
    }
  }
  await deleteStaleDatabases(next.map);
}

async function databaseNames(): Promise<string[]> {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return [];
  return (await indexedDB.databases()).flatMap((d) => (d.name ? [d.name] : []));
}

/** Resolves when the delete is done, or at once when blocked: it then runs after the last connection closes. */
function deleteDatabase(name: string, waitForBlocked = false): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = () => resolve();
    if (!waitForBlocked) req.onblocked = () => resolve();
  });
}

async function deleteStaleDatabases(map: SessionMap) {
  const names = await databaseNames();
  if (!names.length) return;
  const live = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).map(
    (c) => c.id,
  );
  for (const name of staleDatabases(names, map, live, writing)) await deleteDatabase(name);
}

/**
 * A page of the session is going away (client.js, `pagehide`): delete the session's databases.
 * The session comes from the sender's own client id, so a page can only end its own session.
 */
async function endSession(source: ExtendableMessageEvent['source']) {
  if (!(source instanceof WindowClient)) return;
  const sessionId = (await loadState()).map[source.id];
  if (!sessionId) return;
  const names = (await databaseNames()).filter((n) => dbSession(n) === sessionId);
  // Wait through `blocked`: the closing page still holds connections for a moment.
  await Promise.all(names.map((n) => deleteDatabase(n, true)));
}

// ---------- fetch ----------

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const info = {
    url: req.url,
    method: req.method,
    mode: req.mode,
    destination: req.destination,
    accept: req.headers.get('accept'),
  };
  // Runtime files never need a session: leave them to the network (and HTTP caching).
  if (routeRequest(info, ORIGIN, true).kind === 'runtime-asset') return;
  e.respondWith(handle(e, info));
});

async function handle(e: FetchEvent, info: Parameters<typeof routeRequest>[0]): Promise<Response> {
  const req = e.request;
  const sessionId = await findSession(e);
  const route = routeRequest(info, ORIGIN, sessionId !== undefined);
  switch (route.kind) {
    case 'runtime-asset':
    case 'network':
      return fetch(req);
    case 'runtime-html':
      return fetch(`${ORIGIN}/runtime.html`);
    case 'not-found':
      return notFound();
    case 'session-js': {
      const boot = await (
        await caches.open(cacheName(sessionId!))
      ).match(internalKey(ORIGIN, sessionId!, 'boot.json'));
      if (!boot) return notFound();
      return new Response(sessionScript((await boot.json()) as SessionBoot), {
        headers: {
          'content-type': 'text/javascript; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    }
    case 'seed-file': {
      const hit = await (await caches.open(cacheName(sessionId!))).match(route.cacheKey);
      return hit ? withHeaders(hit) : notFound();
    }
    case 'app': {
      const cache = await caches.open(cacheName(sessionId!));
      const hit =
        (await cache.match(route.cacheKey)) ??
        (route.fallbackKey ? await cache.match(route.fallbackKey) : undefined);
      if (!hit) return notFound();
      if (!isHtml(hit.headers.get('content-type'))) return withHeaders(hit);
      const net = await loadNet(sessionId!);
      const sources = connectSources(net.policy, net.harOrigins, net.liveHosts);
      return withHeaders(await bindHtml(hit, sessionId!), {
        'content-security-policy': buildCsp(sources.harOrigins, sources.liveHosts),
        'referrer-policy': 'no-referrer',
        'cache-control': 'no-store',
      });
    }
    case 'har':
      return replayOrLive(e, sessionId!);
  }
}

async function findSession(e: FetchEvent): Promise<string | undefined> {
  const { map, records } = await loadState();
  const r = resolveSession(
    map,
    {
      url: e.request.url,
      isNavigation: e.request.mode === 'navigate',
      clientId: e.clientId,
      resultingClientId: e.resultingClientId,
    },
    known(records),
  );
  if (r.changed) {
    const id = e.resultingClientId;
    const sid = r.sessionId!;
    await updateState((s) => ({ map: { ...s.map, [id]: sid }, records: s.records }));
  }
  return r.sessionId;
}

// ---------- HAR replay and live requests ----------

type Net = SessionNet & { index?: Promise<HarIndex>; counters: ReplayCounters };
const nets = new Map<string, Net>();

async function loadNet(sessionId: string): Promise<Net> {
  let net = nets.get(sessionId);
  if (!net) {
    const hit = await (
      await caches.open(cacheName(sessionId))
    ).match(internalKey(ORIGIN, sessionId, 'net.json'));
    const base = (
      hit
        ? await hit.json()
        : { policy: 'replay-only', liveHosts: [], ignoreParams: [], harOrigins: [] }
    ) as SessionNet;
    net = { ...base, counters: new Map() };
    nets.set(sessionId, net);
  }
  return net;
}

function harIndex(sessionId: string, net: Net): Promise<HarIndex> {
  net.index ??= (async () => {
    const hit = await (
      await caches.open(cacheName(sessionId))
    ).match(internalKey(ORIGIN, sessionId, 'network.har'));
    return indexHar(hit ? await hit.json() : null, net.ignoreParams);
  })();
  return net.index;
}

async function replayOrLive(e: FetchEvent, sessionId: string): Promise<Response> {
  const req = e.request;
  const net = await loadNet(sessionId);
  const method = req.method.toUpperCase();
  const body = BODY_METHODS.includes(method)
    ? new Uint8Array(await req.clone().arrayBuffer())
    : undefined;

  let key: string | undefined;
  let recorded = false;
  if (net.policy !== 'live') {
    key = harKey(method, req.url, net.ignoreParams, body ? await sha256Hex(body) : undefined);
    recorded = (await harIndex(sessionId, net)).has(key);
  }

  const plan = planRequest(req.url, net.policy, net.liveHosts, recorded);
  if (plan === 'replay')
    return toResponse(takeReplay(await harIndex(sessionId, net), net.counters, key!)!);
  if (plan === 'live') return liveFetch(req, body);

  // Tell the app frame (C11). Only origin + path: query strings may carry personal data.
  const url = new URL(req.url);
  const client = await self.clients.get(e.clientId || e.resultingClientId);
  client?.postMessage({
    tapframe: 1,
    type: 'network.miss',
    payload: { url: url.origin + url.pathname },
  });
  return new Response(MISS_BODY, {
    status: 503,
    headers: { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' },
  });
}

/** Live requests never carry the visitor's cookies or a referrer, and always skip caches (SEC-R2). */
function liveFetch(req: Request, body: Uint8Array | undefined): Promise<Response> {
  if (req.mode === 'navigate') return fetch(req);
  return fetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: body as Uint8Array<ArrayBuffer> | undefined,
    mode: req.mode === 'same-origin' ? 'cors' : req.mode,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: req.redirect,
    integrity: req.integrity,
  });
}

function toResponse(rec: RecordedResponse): Response {
  const headers = new Headers();
  for (const [name, value] of rec.headers) {
    try {
      headers.append(name, value);
    } catch {
      // skip headers the browser rejects
    }
  }
  const statusText = /^[\t\x20-\x7e]*$/.test(rec.statusText) ? rec.statusText : '';
  return new Response(rec.body as Uint8Array<ArrayBuffer> | null, {
    status: rec.status,
    statusText,
    headers,
  });
}

/** App HTML with its session.js tag bound to the session. Non-UTF-8 HTML is served unchanged. */
async function bindHtml(res: Response, sessionId: string): Promise<Response> {
  const bytes = await res.arrayBuffer();
  let html: string;
  try {
    html = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new Response(bytes, { headers: res.headers });
  }
  return new Response(bindSessionScript(html, sessionId), { headers: res.headers });
}

function withHeaders(res: Response, extra: Record<string, string> = {}): Response {
  const headers = new Headers(res.headers);
  headers.set('x-content-type-options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(res.body, { status: 200, headers });
}

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { 'content-type': 'text/plain', 'x-content-type-options': 'nosniff' },
  });
}
