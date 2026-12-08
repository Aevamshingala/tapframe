// SEC-R3: a .tapframe file is public once embedded, so the recorded network (HAR) and the storage
// seed are cleaned and scanned before packing. Findings never carry the secret itself: only where
// it is (file, entry, field, origin + path) and what it looks like.

/** Request and response headers that are always removed from a recorded HAR before packing. */
const STRIP_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'set-cookie2',
]);
/** Header names that carry API keys or tokens, e.g. `X-Api-Key`, `x-goog-api-key`, `X-Auth-Token`. */
const STRIP_HEADER_PATTERN =
  /(^|[-_])(api[-_]?key|apikey|auth[-_]?token|access[-_]?token|session[-_]?token|security[-_]?token|private[-_]?token|client[-_]?secret)$/i;

/** Names (query params, form fields, JSON keys, other headers) whose value is likely a secret. */
const SECRET_NAME =
  /pass(word|wd)?$|secret|token|api[-_]?key|apikey|access[-_]?key|private[-_]?key|session[-_]?id|^auth$|^sig(nature)?$|credential/i;
const MIN_SECRET_VALUE = 6;

/** Value patterns. Each is specific enough that a hit is worth a warning on its own. */
const DETECTORS: [kind: string, pattern: RegExp][] = [
  ['JWT', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['bearer token', /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/i],
  ['basic auth credentials', /\bBasic\s+[A-Za-z0-9+/]{12,}={0,2}(?![A-Za-z0-9+/=])/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/],
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ['Stripe secret key', /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ['credentials in a URL', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i],
];
/** `"access_token": "…"` in a JSON or JS text body. Group 1 is the key name (not secret). */
const SECRET_JSON_FIELD = /"([A-Za-z0-9_.-]{1,64})"\s*:\s*"([^"\\]{6,})"/g;

const MAX_FINDINGS = 100;

export type SecretFinding = {
  /** Path inside the .tapframe file, e.g. `seed/network.har`. */
  file: string;
  /** Where in that file, e.g. `entry 3 (GET https://api.example.com/user), response body`. Never a value. */
  location: string;
  /** What it looks like, e.g. `JWT`, or `secret-like field "access_token"`. */
  kind: string;
};

export type SecretReport = {
  /** Removed header counts by lower-case name, e.g. `{ authorization: 2 }`. */
  removedHeaders: Record<string, number>;
  /** HAR `cookies` entries removed. */
  removedCookies: number;
  findings: SecretFinding[];
  /** Findings beyond `MAX_FINDINGS` that were counted but not listed. */
  moreFindings: number;
};

export function emptyReport(): SecretReport {
  return { removedHeaders: {}, removedCookies: 0, findings: [], moreFindings: 0 };
}

export function isSensitiveHeader(name: string): boolean {
  const n = name.trim().toLowerCase();
  return STRIP_HEADERS.has(n) || STRIP_HEADER_PATTERN.test(n);
}

/** Detector kinds that match `text` (the text itself is never returned). */
export function detectSecrets(text: string): string[] {
  const kinds = DETECTORS.filter(([, p]) => p.test(text)).map(([k]) => k);
  for (const m of text.matchAll(SECRET_JSON_FIELD)) {
    if (SECRET_NAME.test(m[1]!) && !isPlaceholder(m[2]!)) kinds.push(`secret-like field "${m[1]}"`);
  }
  return [...new Set(kinds)];
}

/** Values that are obviously not secrets: empty-ish, booleans, `null`, masks like `***`. */
function isPlaceholder(value: string): boolean {
  const v = value.trim();
  return (
    v.length < MIN_SECRET_VALUE ||
    /^(true|false|null|undefined|none|redacted|\[redacted\]|<redacted>)$/i.test(v) ||
    /^[*x•.\-_]+$/i.test(v)
  );
}

/**
 * Origin + path of a recorded URL, for messages. The query is dropped (it may hold personal data),
 * and any path segment that looks like a token is replaced, so the label can't leak a secret.
 */
export function safeUrlLabel(url: unknown): string {
  if (typeof url !== 'string') return '(no URL)';
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return '(invalid URL)';
  }
  const path = parsed.pathname
    .split('/')
    .map((seg) =>
      seg.length > 24 ||
      (/[0-9]/.test(seg) && seg.length > 12) ||
      detectSecrets(decodeSafe(seg)).length > 0
        ? '…'
        : seg,
    )
    .join('/');
  return parsed.origin + path;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

class Collector {
  readonly report = emptyReport();
  private readonly seen = new Set<string>();

  constructor(private readonly file: string) {}

  add(location: string, kind: string) {
    const key = `${location}\n${kind}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.report.findings.length < MAX_FINDINGS) {
      this.report.findings.push({ file: this.file, location, kind });
    } else {
      this.report.moreFindings++;
    }
  }

  scan(location: string, text: unknown) {
    if (typeof text !== 'string' || text === '') return;
    for (const kind of detectSecrets(text)) this.add(location, kind);
  }

  /** A name/value pair (query param, form field, header): flag secret-like names with real values. */
  scanPair(location: string, what: string, name: unknown, value: unknown) {
    if (typeof name !== 'string') return;
    if (typeof value === 'string' && SECRET_NAME.test(name) && !isPlaceholder(value)) {
      this.add(location, `secret-like ${what} "${name}"`);
    }
    this.scan(location, value);
  }
}

/**
 * Returns a copy of `har` with sensitive headers and all `cookies` removed, plus what was removed
 * and every potential secret found in URLs, headers and request/response bodies.
 * The input is not modified.
 */
export function sanitizeHar(har: unknown, file: string): { har: unknown; report: SecretReport } {
  const out: unknown = structuredClone(har);
  const c = new Collector(file);
  const entries = isObject(out) && isObject(out.log) ? out.log.entries : undefined;
  if (!Array.isArray(entries)) {
    c.scan('(whole file)', JSON.stringify(out));
    return { har: out, report: c.report };
  }

  entries.forEach((entry, i) => {
    if (!isObject(entry)) return;
    const req = isObject(entry.request) ? entry.request : {};
    const res = isObject(entry.response) ? entry.response : {};
    const where = `entry ${i + 1} (${typeof req.method === 'string' ? req.method.toUpperCase() : '?'} ${safeUrlLabel(req.url)})`;

    for (const [side, msg] of [
      ['request', req],
      ['response', res],
    ] as const) {
      if (Array.isArray(msg.headers)) {
        const kept = msg.headers.filter((h: unknown) => {
          if (!isObject(h) || typeof h.name !== 'string') return true;
          if (!isSensitiveHeader(h.name)) return true;
          const n = h.name.toLowerCase();
          c.report.removedHeaders[n] = (c.report.removedHeaders[n] ?? 0) + 1;
          return false;
        });
        msg.headers = kept;
        for (const h of kept) {
          if (isObject(h)) c.scanPair(`${where}, ${side} header`, 'header', h.name, h.value);
        }
      }
      if (Array.isArray(msg.cookies)) {
        c.report.removedCookies += msg.cookies.length;
        msg.cookies = [];
      }
    }

    c.scan(`${where}, URL`, req.url);
    if (typeof req.url === 'string') {
      try {
        for (const [k, v] of new URL(req.url).searchParams)
          c.scanPair(`${where}, URL`, 'query parameter', k, v);
      } catch {
        // not a URL: scanned as text above
      }
    }
    if (Array.isArray(req.queryString)) {
      for (const q of req.queryString) {
        if (isObject(q)) c.scanPair(`${where}, URL`, 'query parameter', q.name, q.value);
      }
    }
    const post = isObject(req.postData) ? req.postData : undefined;
    if (post) {
      c.scan(`${where}, request body`, post.text);
      if (typeof post.text === 'string' && /x-www-form-urlencoded/i.test(String(post.mimeType))) {
        for (const [k, v] of new URLSearchParams(post.text))
          c.scanPair(`${where}, request body`, 'form field', k, v);
      }
      if (Array.isArray(post.params)) {
        for (const p of post.params) {
          if (isObject(p)) c.scanPair(`${where}, request body`, 'form field', p.name, p.value);
        }
      }
    }
    const content = isObject(res.content) ? res.content : undefined;
    if (content && typeof content.text === 'string') {
      c.scan(
        `${where}, response body`,
        content.encoding === 'base64' ? decodeBase64Text(content.text) : content.text,
      );
    }
    c.scan(`${where}, redirect URL`, res.redirectURL);

    // Anything else in the entry (browser-specific fields like `_webSocketMessages`).
    const rest = { ...entry, request: undefined, response: undefined };
    c.scan(`${where}, other fields`, JSON.stringify(rest));
  });
  return { har: out, report: c.report };
}

/** Decodes a base64 body as UTF-8 for scanning; binary bodies give mostly unmatched noise. */
function decodeBase64Text(text: string): string {
  try {
    return Buffer.from(text, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

/** Scans `seed/storage.json` values (it is packed as is: the app reads these values on purpose). */
export function scanStorageSeed(value: unknown, file: string): SecretReport {
  const c = new Collector(file);
  if (!isObject(value)) return c.report;
  for (const [mapName, map] of Object.entries(value)) {
    if (!isObject(map)) continue;
    for (const [k, v] of Object.entries(map)) c.scanPair(`${mapName}`, 'key', k, v);
  }
  return c.report;
}

export function mergeReports(a: SecretReport, b: SecretReport): SecretReport {
  const removedHeaders = { ...a.removedHeaders };
  for (const [k, n] of Object.entries(b.removedHeaders))
    removedHeaders[k] = (removedHeaders[k] ?? 0) + n;
  const findings = [...a.findings, ...b.findings];
  return {
    removedHeaders,
    removedCookies: a.removedCookies + b.removedCookies,
    findings: findings.slice(0, MAX_FINDINGS),
    moreFindings: a.moreFindings + b.moreFindings + Math.max(0, findings.length - MAX_FINDINGS),
  };
}

/**
 * Log lines for a report. They name locations and kinds only, never values. `stage` is where the
 * cleaning ran: `pack` (tapframe build) or `record` (tapframe record, before the HAR is saved).
 */
export function secretWarnings(report: SecretReport, stage: 'pack' | 'record' = 'pack'): string[] {
  const lines: string[] = [];
  const removed = Object.entries(report.removedHeaders);
  if (removed.length || report.removedCookies) {
    const parts = removed.map(([name, n]) => `${name} ×${n}`);
    if (report.removedCookies) parts.push(`cookies ×${report.removedCookies}`);
    lines.push(
      `Removed sensitive data from the recorded network ${stage === 'pack' ? 'before packing' : 'before saving'}: ${parts.join(', ')}.`,
    );
  }
  for (const f of report.findings) {
    lines.push(`Possible secret in ${f.file}, ${f.location}: ${f.kind} (value not shown).`);
  }
  if (report.moreFindings) lines.push(`…and ${report.moreFindings} more possible secrets.`);
  if (report.findings.length || report.moreFindings) {
    lines.push(
      stage === 'pack'
        ? 'A .tapframe file is public once embedded. Record with a test account, or remove these values, then build again.'
        : 'A .tapframe file is public once embedded, and tapframe build packs this file. Record again with a test account, or remove these values before building.',
    );
  }
  return lines;
}
