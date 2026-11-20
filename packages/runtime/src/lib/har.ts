// HAR replay: request keys, the recorded-response index, ordered replay and the miss policy.
// Pure (URL, TextEncoder, atob, crypto.subtle), shared by sw.js and the tests.
import type { NetworkPolicy } from '@tapframe/schema';

export type HarHeader = { name: string; value: string };
export type HarEntry = {
  request: { method: string; url: string; postData?: { text?: string } };
  response: {
    status: number;
    statusText?: string;
    headers?: HarHeader[];
    content?: { text?: string; encoding?: string };
  };
};

export type RecordedResponse = {
  status: number;
  statusText: string;
  headers: [string, string][];
  /** `null` for statuses that can't have a body (204, 205, 304). */
  body: Uint8Array | null;
};

/** Request key → recorded responses, in recording order. */
export type HarIndex = Map<string, RecordedResponse[]>;
/** Request key → how many times it has been replayed. */
export type ReplayCounters = Map<string, number>;

export const BODY_METHODS: readonly string[] = ['POST', 'PUT', 'PATCH'];

/** Body of the 503 sent on a miss that may not go to the network. */
export const MISS_BODY = JSON.stringify({ error: 'tapframe: response not recorded' });

// Headers that would make a replayed body wrong (it's stored decoded) or that `Headers` rejects.
const DROPPED_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'set-cookie',
  'set-cookie2',
]);
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

/**
 * `origin + path`, then the query with `ignoreParams` removed and the rest sorted by name,
 * then by value. The fragment is dropped.
 */
export function normalizeUrl(url: string, ignoreParams: readonly string[]): string {
  const u = new URL(url);
  const params = [...u.searchParams].filter(([name]) => !ignoreParams.includes(name));
  params.sort(([an, av], [bn, bv]) =>
    an < bn ? -1 : an > bn ? 1 : av < bv ? -1 : av > bv ? 1 : 0,
  );
  const query = new URLSearchParams(params).toString();
  return u.origin + u.pathname + (query ? `?${query}` : '');
}

/** HAR key: `METHOD normalized-url`, plus the body's sha256 for POST, PUT and PATCH. */
export function harKey(
  method: string,
  url: string,
  ignoreParams: readonly string[],
  bodySha256 = EMPTY_SHA256,
): string {
  const m = method.toUpperCase();
  const base = `${m} ${normalizeUrl(url, ignoreParams)}`;
  return BODY_METHODS.includes(m) ? `${base} ${bodySha256}` : base;
}

export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Builds the replay index from a parsed HAR. Entries that can't be replayed (malformed, bad
 * URL, status outside 200–599, e.g. Chrome's status 0 for blocked requests) are skipped.
 */
export async function indexHar(har: unknown, ignoreParams: readonly string[]): Promise<HarIndex> {
  const index: HarIndex = new Map();
  for (const entry of harEntries(har)) {
    const { request, response } = entry;
    if (!Number.isInteger(response.status) || response.status < 200 || response.status > 599) {
      continue;
    }
    let key: string;
    try {
      const method = request.method.toUpperCase();
      const bodyHash = BODY_METHODS.includes(method)
        ? await sha256Hex(request.postData?.text ?? '')
        : undefined;
      key = harKey(method, request.url, ignoreParams, bodyHash);
    } catch {
      continue; // invalid URL
    }
    const list = index.get(key) ?? [];
    list.push(toRecorded(entry));
    index.set(key, list);
  }
  return index;
}

/** Next recorded response for `key`: in recording order, then the last one repeats. */
export function takeReplay(
  index: HarIndex,
  counters: ReplayCounters,
  key: string,
): RecordedResponse | undefined {
  const list = index.get(key);
  if (!list || list.length === 0) return undefined;
  const n = counters.get(key) ?? 0;
  counters.set(key, n + 1);
  return list[Math.min(n, list.length - 1)];
}

/** Whether the policy reads the HAR at all. `live` ignores it completely (M1.2-a). */
export function usesHar(policy: NetworkPolicy): boolean {
  return policy !== 'live';
}

/**
 * How to answer a cross-origin request (M1.2-a):
 * - `replay-only`: recorded → `replay`, else `miss`.
 * - `replay-then-live`: recorded → `replay`, else `live` for a listed host, else `miss`.
 * - `live`: the HAR is ignored; a listed host → `live` (always fresh), else `miss`.
 * `miss` = 503 with `MISS_BODY` + `network.miss`. Only listed hosts ever reach the network.
 */
export function planRequest(
  url: string,
  policy: NetworkPolicy,
  liveHosts: readonly string[],
  recorded: boolean,
): 'replay' | 'live' | 'miss' {
  if (policy !== 'live' && recorded) return 'replay';
  if (policy === 'replay-only') return 'miss';
  return isLiveHost(url, liveHosts) ? 'live' : 'miss';
}

/** `liveHosts` entries are hosts (`api.example.com`, `localhost:8080`) or origins (`https://api.example.com`). */
export function isLiveHost(url: string, liveHosts: readonly string[]): boolean {
  const u = new URL(url);
  return liveHosts.some((entry) => {
    if (entry.includes('://')) {
      try {
        return new URL(entry).origin === u.origin;
      } catch {
        return false;
      }
    }
    return entry.toLowerCase() === u.host || entry.toLowerCase() === u.hostname;
  });
}

/** Unique http(s) origins of the recorded requests, sorted. The worker adds them to the CSP (C1). */
export function harOrigins(har: unknown): string[] {
  const origins = new Set<string>();
  for (const { request } of harEntries(har)) {
    try {
      const u = new URL(request.url);
      if (u.protocol === 'http:' || u.protocol === 'https:') origins.add(u.origin);
    } catch {
      // skip invalid URLs
    }
  }
  return [...origins].sort();
}

function harEntries(har: unknown): HarEntry[] {
  const entries = (har as { log?: { entries?: unknown } } | null)?.log?.entries;
  if (!Array.isArray(entries)) return [];
  return entries.filter(
    (e): e is HarEntry =>
      typeof e?.request?.method === 'string' &&
      typeof e.request.url === 'string' &&
      typeof e.response?.status === 'number',
  );
}

function toRecorded({ response }: HarEntry): RecordedResponse {
  const headers: [string, string][] = [];
  for (const h of response.headers ?? []) {
    if (typeof h?.name !== 'string' || typeof h.value !== 'string') continue;
    const name = h.name.toLowerCase();
    // HTTP/2 pseudo-headers (":status") are invalid header names.
    if (name.startsWith(':') || DROPPED_HEADERS.has(name)) continue;
    headers.push([h.name, h.value]);
  }
  return {
    status: response.status,
    statusText: response.statusText ?? '',
    headers,
    body: NULL_BODY_STATUSES.has(response.status) ? null : decodeBody(response.content),
  };
}

function decodeBody(content: HarEntry['response']['content']): Uint8Array {
  const text = content?.text ?? '';
  if (content?.encoding === 'base64') {
    try {
      return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    } catch {
      return new Uint8Array(0);
    }
  }
  return new TextEncoder().encode(text);
}
