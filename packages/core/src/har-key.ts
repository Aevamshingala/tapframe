// HAR request keys and host lists, shared by the runtime's replay (sw.js) and `tapframe record`, so
// a recorded request and its replay always compute the same key. Pure: no Node APIs, so the runtime
// can bundle it (import from '@tapframe/core/har-key').

export const BODY_METHODS: readonly string[] = ['POST', 'PUT', 'PATCH'];

/** sha256 of an empty body: the key part for a POST, PUT or PATCH without one. */
export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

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

/**
 * Whether `url` is on a host list (`seed.liveHosts`, `tapframe record --hosts`). Entries are hosts
 * (`api.example.com`, matching any port), a host and port (`localhost:8080`) or an origin
 * (`https://api.example.com`). Wildcard entries never match.
 */
export function hostListed(url: string, hosts: readonly string[]): boolean {
  const u = new URL(url);
  return hosts.some((entry) => {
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
