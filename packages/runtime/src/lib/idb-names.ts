// IndexedDB database names per session (SEC-R1). client.js prefixes every database the app opens;
// the worker deletes the databases of sessions that have no live page left.
// The prefix keeps demos from colliding; it is NOT a security boundary (see SECURITY.md SEC-R1).
import type { SessionMap } from './session-map.js';

const PREFIX = 'tapframe:';

/** `tapframe:<sessionId>:`. Session ids have no `:`, so the session is always recoverable. */
export function dbPrefix(sessionId: string): string {
  return `${PREFIX}${sessionId}:`;
}

/** The session a database belongs to, or undefined for names client.js didn't create. */
export function dbSession(name: string): string | undefined {
  if (!name.startsWith(PREFIX)) return undefined;
  const end = name.indexOf(':', PREFIX.length);
  return end > PREFIX.length ? name.slice(PREFIX.length, end) : undefined;
}

/**
 * Databases to delete: those of a session with no open page (no live client mapped to it) that
 * isn't being written. Covers pages that closed without running their own cleanup (crash, kill).
 */
export function staleDatabases(
  names: readonly string[],
  map: SessionMap,
  liveClientIds: readonly string[],
  writing: ReadonlySet<string>,
): string[] {
  const live = new Set(liveClientIds.map((id) => map[id]).filter((s) => s !== undefined));
  return names.filter((name) => {
    const session = dbSession(name);
    return session !== undefined && !live.has(session) && !writing.has(session);
  });
}
