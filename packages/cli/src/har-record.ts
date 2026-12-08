// `tapframe record` (M3.2), the pure part: the --hosts list, turning what the page reports into HAR
// 1.2 entries (every field checked: the page is not trusted), compaction with the runtime's own
// request keys, and the HAR document. Files and servers are in har-file.ts and record-proxy.ts.
import { createHash } from 'node:crypto';
import {
  BODY_METHODS,
  emptyReport,
  harKey,
  hostListed,
  isSensitiveHeader,
  safeUrlLabel,
  type SecretReport,
} from '@tapframe/core';
import { invalidArg } from './errors.js';

/** One response body, decoded. Larger responses aren't recorded (the page reports them). */
export const MAX_BODY_BYTES = 10 * 1024 * 1024;
/** One report from the page: a body at the limit in base64 plus headers. */
export const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;
/** Everything recorded in one session (the .tapframe limit is 50 MB, zipped). */
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const MAX_ENTRIES = 5000;
const MAX_HEADERS = 256;
const MAX_HEADER_VALUE = 16 * 1024;
const MAX_URL = 8 * 1024;
const MAX_HOSTS = 50;

/** Request headers worth keeping: they describe the body. Nothing else the app sent is recorded. */
export const KEPT_REQUEST_HEADERS: readonly string[] = ['content-type', 'accept'];

export type HarHeader = { name: string; value: string };
export type HarEntry = {
  startedDateTime: string;
  time: number;
  request: {
    method: string;
    url: string;
    httpVersion: string;
    headers: HarHeader[];
    queryString: HarHeader[];
    cookies: [];
    headersSize: -1;
    bodySize: number;
    postData?: { mimeType: string; text: string };
  };
  response: {
    status: number;
    statusText: string;
    httpVersion: string;
    headers: HarHeader[];
    cookies: [];
    content: { size: number; mimeType: string; text: string; encoding?: 'base64' };
    redirectURL: string;
    headersSize: -1;
    bodySize: -1;
  };
  cache: Record<string, never>;
  timings: { send: number; wait: number; receive: number };
};

/**
 * `--hosts`: hosts (`api.example.com`), hosts with a port (`localhost:8080`) or origins
 * (`https://api.example.com`), separated by commas or spaces. Same forms as `seed.liveHosts`;
 * wildcards are refused, so every recorded host is named on purpose.
 */
export function parseHosts(value: string, flag = '--hosts'): string[] {
  const fix = `List each API host, e.g. ${flag} api.example.com,localhost:8080.`;
  const entries = value
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) throw invalidArg(flag, 'needs at least one host.', fix);
  if (entries.length > MAX_HOSTS) {
    throw invalidArg(flag, `lists ${entries.length} hosts; the limit is ${MAX_HOSTS}.`, fix);
  }
  const hosts = new Set<string>();
  for (const entry of entries) {
    if (entry.includes('*')) {
      throw invalidArg(flag, `'${entry}': wildcards aren't allowed.`, fix);
    }
    if (entry.includes('://')) {
      let u: URL | undefined;
      try {
        u = new URL(entry);
      } catch {
        u = undefined;
      }
      if (
        !u ||
        (u.protocol !== 'http:' && u.protocol !== 'https:') ||
        u.username ||
        u.password ||
        u.search ||
        u.hash ||
        !/^[a-z][a-z0-9+.-]*:\/\/[^/?#]+\/?$/i.test(entry)
      ) {
        throw invalidArg(flag, `'${entry}' isn't a host or an http(s) origin.`, fix);
      }
      hosts.add(u.origin);
      continue;
    }
    const m =
      /^(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*)(:(\d{1,5}))?$/i.exec(
        entry,
      );
    if (!m || (m[6] !== undefined && (Number(m[6]) < 1 || Number(m[6]) > 65535))) {
      throw invalidArg(flag, `'${entry}' isn't a host or an http(s) origin.`, fix);
    }
    hosts.add(entry.toLowerCase());
  }
  return [...hosts];
}

/** What the in-page recorder sends for one request (see recorder-script.ts). Untrusted. */
export type ReportOutcome =
  | { kind: 'entry'; entry: HarEntry; removed: SecretReport }
  | { kind: 'skipped'; label: string; reason: string }
  | { kind: 'rejected'; reason: string };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const SKIP_REASONS: Readonly<Record<string, string>> = {
  opaque: "the response is opaque (a no-cors request), so the page can't read it",
  'too-large': `the response is larger than ${MAX_BODY_BYTES / 1024 / 1024} MB`,
  unreadable: "the page couldn't read the response body",
  'body-unavailable':
    'its request body is a stream, a file or multipart form data, which replay can’t match',
  'network-error': 'the request failed (network error or CORS)',
};

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,256}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function headerList(value: unknown): HarHeader[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_HEADERS) return null;
  const out: HarHeader[] = [];
  for (const h of value) {
    if (!isObject(h) || typeof h.name !== 'string' || typeof h.value !== 'string') return null;
    if (!HEADER_NAME.test(h.name) || h.value.length > MAX_HEADER_VALUE) return null;
    if (/[\r\n\0]/.test(h.value)) return null;
    out.push({ name: h.name, value: h.value });
  }
  return out;
}

const shortString = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.length <= max ? v : undefined;

/** Removes sensitive headers (SEC-R3: the same list as core.pack), counting what went. */
function dropSensitive(headers: HarHeader[], removed: SecretReport): HarHeader[] {
  return headers.filter((h) => {
    if (!isSensitiveHeader(h.name)) return true;
    const n = h.name.toLowerCase();
    removed.removedHeaders[n] = (removed.removedHeaders[n] ?? 0) + 1;
    return false;
  });
}

/**
 * Checks one report from the page and turns it into a HAR entry. Requests to hosts that aren't
 * listed are rejected even if the page sends them; sensitive headers are dropped here, before the
 * entry is kept in memory, and only Content-Type and Accept are kept from the request.
 */
export function entryFromReport(
  report: unknown,
  hosts: readonly string[],
  now: () => Date = () => new Date(),
): ReportOutcome {
  if (!isObject(report)) return { kind: 'rejected', reason: 'not an object' };
  const method = typeof report.method === 'string' ? report.method.toUpperCase() : '';
  if (!/^[A-Z]{1,16}$/.test(method)) return { kind: 'rejected', reason: 'invalid method' };
  const url = shortString(report.url, MAX_URL);
  let parsed: URL;
  try {
    parsed = new URL(url ?? '');
  } catch {
    return { kind: 'rejected', reason: 'invalid URL' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { kind: 'rejected', reason: 'not an http(s) URL' };
  }
  if (parsed.username || parsed.password) {
    return { kind: 'rejected', reason: 'credentials in the URL' };
  }
  if (!hostListed(parsed.href, hosts)) return { kind: 'rejected', reason: 'host not listed' };
  const label = `${method} ${safeUrlLabel(parsed.href)}`;

  if (report.skipped !== undefined) {
    const reason = typeof report.skipped === 'string' ? SKIP_REASONS[report.skipped] : undefined;
    return reason ? { kind: 'skipped', label, reason } : { kind: 'rejected', reason: 'invalid' };
  }

  const status = report.status;
  if (typeof status !== 'number' || !Number.isInteger(status) || status < 200 || status > 599) {
    return {
      kind: 'skipped',
      label,
      reason: `status ${String(status)} can't be replayed (only 200–599)`,
    };
  }
  const requestHeaders = headerList(report.requestHeaders);
  const responseHeaders = headerList(report.responseHeaders);
  if (!requestHeaders || !responseHeaders) return { kind: 'rejected', reason: 'invalid headers' };

  let postData: { mimeType: string; text: string } | undefined;
  if (report.postData !== undefined) {
    const p = report.postData;
    if (!isObject(p) || typeof p.text !== 'string' || p.text.length > MAX_BODY_BYTES) {
      return { kind: 'rejected', reason: 'invalid request body' };
    }
    // An empty body on a GET (XHR send of an empty buffer) isn't a body.
    if (p.text !== '' || BODY_METHODS.includes(method)) {
      postData = { mimeType: shortString(p.mimeType, 256) ?? '', text: p.text };
    }
  }

  const c = isObject(report.content) ? report.content : {};
  const text = typeof c.text === 'string' ? c.text : '';
  const encoding = c.encoding === 'base64' ? 'base64' : undefined;
  if (c.encoding !== undefined && encoding === undefined) {
    return { kind: 'rejected', reason: 'invalid body encoding' };
  }
  if (encoding && !BASE64.test(text)) return { kind: 'rejected', reason: 'invalid base64 body' };
  const size = encoding ? Math.floor((text.length * 3) / 4) : Buffer.byteLength(text);
  if (size > MAX_BODY_BYTES) return { kind: 'skipped', label, reason: SKIP_REASONS['too-large']! };

  const removed = emptyReport();
  const reqHeaders = dropSensitive(
    requestHeaders.filter((h) => KEPT_REQUEST_HEADERS.includes(h.name.toLowerCase())),
    removed,
  );
  const resHeaders = dropSensitive(responseHeaders, removed);
  const contentType = resHeaders.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? '';

  const started = typeof report.startedDateTime === 'string' ? report.startedDateTime : '';
  const startedAt = Number.isNaN(Date.parse(started)) ? now() : new Date(started);
  const time =
    typeof report.time === 'number' && Number.isFinite(report.time) && report.time >= 0
      ? Math.min(Math.round(report.time), 3_600_000)
      : 0;

  const entry: HarEntry = {
    startedDateTime: startedAt.toISOString(),
    time,
    request: {
      method,
      url: parsed.href,
      httpVersion: 'HTTP/1.1',
      headers: reqHeaders,
      queryString: [...parsed.searchParams].map(([name, value]) => ({ name, value })),
      cookies: [],
      headersSize: -1,
      bodySize: postData ? Buffer.byteLength(postData.text) : 0,
      ...(postData ? { postData } : {}),
    },
    response: {
      status,
      statusText: shortString(report.statusText, 256) ?? '',
      httpVersion: 'HTTP/1.1',
      headers: resHeaders,
      cookies: [],
      content: {
        size,
        mimeType: shortString(c.mimeType, 256) || contentType,
        text,
        ...(encoding ? { encoding } : {}),
      },
      redirectURL: '',
      headersSize: -1,
      bodySize: -1,
    },
    cache: {},
    timings: { send: 0, wait: time, receive: 0 },
  };
  return { kind: 'entry', entry, removed };
}

/** The entries of one recording session, within MAX_ENTRIES and MAX_TOTAL_BYTES. */
export class Recording {
  readonly entries: HarEntry[] = [];
  /** Headers dropped from the entries (SEC-R3), for the summary. */
  readonly removed: SecretReport = emptyReport();
  private bytes = 0;

  constructor(
    private readonly hosts: readonly string[],
    private readonly now: () => Date = () => new Date(),
    private readonly limits = { entries: MAX_ENTRIES, bytes: MAX_TOTAL_BYTES },
  ) {}

  /** Checks and keeps one report. `full` once the limits are reached (nothing more is kept). */
  add(report: unknown): ReportOutcome | { kind: 'full' } {
    const outcome = entryFromReport(report, this.hosts, this.now);
    if (outcome.kind !== 'entry') return outcome;
    const size = entryBytes(outcome.entry);
    if (this.entries.length >= this.limits.entries || this.bytes + size > this.limits.bytes) {
      return { kind: 'full' };
    }
    this.entries.push(outcome.entry);
    this.bytes += size;
    for (const [name, n] of Object.entries(outcome.removed.removedHeaders)) {
      this.removed.removedHeaders[name] = (this.removed.removedHeaders[name] ?? 0) + n;
    }
    return outcome;
  }
}

/** Approximate memory an entry holds, for MAX_TOTAL_BYTES. */
export function entryBytes(entry: HarEntry): number {
  return (
    entry.response.content.text.length +
    (entry.request.postData?.text.length ?? 0) +
    entry.request.url.length +
    1024
  );
}

/** The runtime's replay key for a HAR entry (core har-key), or null when it can't be replayed. */
export function entryKey(entry: unknown, ignoreParams: readonly string[]): string | null {
  if (!isObject(entry) || !isObject(entry.request)) return null;
  const { method, url, postData } = entry.request;
  if (typeof method !== 'string' || typeof url !== 'string') return null;
  const m = method.toUpperCase();
  const text = isObject(postData) && typeof postData.text === 'string' ? postData.text : '';
  try {
    return harKey(
      m,
      url,
      ignoreParams,
      BODY_METHODS.includes(m)
        ? createHash('sha256').update(text, 'utf8').digest('hex')
        : undefined,
    );
  } catch {
    return null;
  }
}

/** What the replay serves from an entry: equal signatures replay identically. */
function responseSignature(entry: unknown): string {
  const r = isObject(entry) && isObject(entry.response) ? entry.response : {};
  const c = isObject(r.content) ? r.content : {};
  return JSON.stringify([r.status, r.statusText, r.headers, c.text, c.encoding]);
}

/**
 * Lossless compaction for replay. The runtime replays a key's responses in order and then repeats
 * the last, so identical responses at the end of a key's list change nothing: [A, B, B] replays
 * exactly like [A, B]. Reloading a page while recording otherwise grows the HAR with copies.
 * Order is kept; entries the runtime can't key are kept as they are.
 */
export function compactEntries<T>(entries: readonly T[], ignoreParams: readonly string[]): T[] {
  const byKey = new Map<string, number[]>();
  entries.forEach((entry, i) => {
    const key = entryKey(entry, ignoreParams);
    if (key === null) return;
    const list = byKey.get(key) ?? [];
    list.push(i);
    byKey.set(key, list);
  });
  const drop = new Set<number>();
  for (const list of byKey.values()) {
    while (list.length >= 2) {
      const last = list[list.length - 1]!;
      const prev = list[list.length - 2]!;
      if (responseSignature(entries[last]!) !== responseSignature(entries[prev]!)) break;
      drop.add(last);
      list.pop();
    }
  }
  return entries.filter((_, i) => !drop.has(i));
}

/** A HAR 1.2 document. `base` (an existing HAR, for --append) keeps its other fields. */
export function harDocument(
  entries: readonly unknown[],
  cliVersion: string,
  base?: { log: Json } & Json,
): { log: Json } {
  if (base) return { ...base, log: { ...base.log, entries: [...entries] } };
  return {
    log: {
      version: '1.2',
      creator: { name: 'tapframe record', version: cliVersion },
      entries: [...entries],
    },
  };
}

/** An existing HAR for --append: parsed JSON with `log.entries`. */
export function isHarDocument(value: unknown): value is { log: Json & { entries: unknown[] } } {
  return isObject(value) && isObject(value.log) && Array.isArray(value.log.entries);
}
