// Client → session mapping. Workers can be stopped at any time, so the map is persisted
// (as JSON in cache `tapframe-meta`) and every function here returns a new map.

/** Client id → session id. */
export type SessionMap = Readonly<Record<string, string>>;

export type SessionRecord = { sessionId: string; createdAt: number };

export type FetchClientInfo = {
  url: string;
  isNavigation: boolean;
  /** `FetchEvent.clientId`: the client that made a subresource request. */
  clientId: string;
  /** `FetchEvent.resultingClientId`: the client a navigation creates. */
  resultingClientId: string;
};

export type ResolvedSession = {
  sessionId: string | undefined;
  map: SessionMap;
  /** True when `map` differs from the input and should be persisted. */
  changed: boolean;
};

/** Session caches older than this are deleted on runtime start. */
export const SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/**
 * Finds the session for a request. A navigation carries `__s`; if that session exists, the
 * navigation's resulting client is mapped to it. Subresources are looked up by `clientId`.
 * Session ids that aren't in `knownSessions` are ignored.
 */
export function resolveSession(
  map: SessionMap,
  info: FetchClientInfo,
  knownSessions: ReadonlySet<string>,
): ResolvedSession {
  if (info.isNavigation) {
    const sessionId = new URL(info.url).searchParams.get('__s') ?? undefined;
    if (!sessionId || !knownSessions.has(sessionId)) {
      return { sessionId: undefined, map, changed: false };
    }
    if (!info.resultingClientId || map[info.resultingClientId] === sessionId) {
      return { sessionId, map, changed: false };
    }
    return { sessionId, map: { ...map, [info.resultingClientId]: sessionId }, changed: true };
  }
  const sessionId = info.clientId ? map[info.clientId] : undefined;
  return {
    sessionId: sessionId && knownSessions.has(sessionId) ? sessionId : undefined,
    map,
    changed: false,
  };
}

/** Drops mappings to sessions that no longer exist. */
export function pruneSessionMap(map: SessionMap, knownSessions: ReadonlySet<string>): SessionMap {
  return Object.fromEntries(Object.entries(map).filter(([, s]) => knownSessions.has(s)));
}

/** Session ids whose caches are older than `maxAgeMs`. */
export function expiredSessions(
  records: readonly SessionRecord[],
  now: number,
  maxAgeMs = SESSION_MAX_AGE_MS,
): string[] {
  return records.filter((r) => now - r.createdAt > maxAgeMs).map((r) => r.sessionId);
}

export function serializeSessionMap(map: SessionMap): string {
  return JSON.stringify(map);
}

/** Parses a persisted map; anything malformed gives an empty map rather than an error. */
export function parseSessionMap(text: string | null | undefined): SessionMap {
  if (!text) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '',
      ),
    );
  } catch {
    return {};
  }
}
