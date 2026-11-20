import { describe, expect, it } from 'vitest';
import {
  expiredSessions,
  parseSessionMap,
  pruneSessionMap,
  resolveSession,
  serializeSessionMap,
  SESSION_MAX_AGE_MS,
} from './session-map.js';

const ORIGIN = 'http://localhost:4281';
const known = new Set(['s1', 's2']);

const navigation = (url: string, resultingClientId = 'client-a') => ({
  url: ORIGIN + url,
  isNavigation: true,
  clientId: '',
  resultingClientId,
});
const subresource = (clientId: string) => ({
  url: `${ORIGIN}/app/x.js`,
  isNavigation: false,
  clientId,
  resultingClientId: '',
});

describe('resolveSession', () => {
  it('maps a navigation with __s to its resulting client', () => {
    const r = resolveSession({}, navigation('/app/?__s=s1'), known);
    expect(r).toEqual({ sessionId: 's1', map: { 'client-a': 's1' }, changed: true });
  });

  it('finds the session of a subresource by clientId', () => {
    const map = resolveSession({}, navigation('/app/?__s=s1'), known).map;
    expect(resolveSession(map, subresource('client-a'), known)).toEqual({
      sessionId: 's1',
      map,
      changed: false,
    });
    expect(resolveSession(map, subresource('client-b'), known).sessionId).toBeUndefined();
  });

  it('keeps two sessions apart (two players on one page)', () => {
    let map = resolveSession({}, navigation('/app/?__s=s1', 'a'), known).map;
    map = resolveSession(map, navigation('/app/?__s=s2', 'b'), known).map;
    expect(resolveSession(map, subresource('a'), known).sessionId).toBe('s1');
    expect(resolveSession(map, subresource('b'), known).sessionId).toBe('s2');
  });

  it('does not report a change when the mapping already exists', () => {
    const map = { 'client-a': 's1' };
    expect(resolveSession(map, navigation('/app/?__s=s1'), known)).toEqual({
      sessionId: 's1',
      map,
      changed: false,
    });
  });

  it('ignores a navigation without __s, or with an unknown session', () => {
    expect(resolveSession({}, navigation('/app/'), known)).toEqual({
      sessionId: undefined,
      map: {},
      changed: false,
    });
    expect(resolveSession({}, navigation('/app/?__s=forged'), known).sessionId).toBeUndefined();
  });

  it('serves a navigation even when the browser gives no resultingClientId', () => {
    expect(resolveSession({}, navigation('/app/?__s=s1', ''), known)).toEqual({
      sessionId: 's1',
      map: {},
      changed: false,
    });
  });

  it('ignores a mapping to a session that has since been deleted', () => {
    expect(resolveSession({ a: 'old' }, subresource('a'), known).sessionId).toBeUndefined();
  });

  it('does not mutate the input map', () => {
    const map = Object.freeze({ x: 's2' });
    expect(() => resolveSession(map, navigation('/app/?__s=s1'), known)).not.toThrow();
    expect(map).toEqual({ x: 's2' });
  });
});

describe('persistence', () => {
  it('round-trips through JSON (the worker restarted)', () => {
    const map = { a: 's1', b: 's2' };
    expect(parseSessionMap(serializeSessionMap(map))).toEqual(map);
  });

  it.each([null, undefined, '', 'not json', '[]', '"x"', 'null'])(
    'parses %j as an empty map',
    (text) => {
      expect(parseSessionMap(text)).toEqual({});
    },
  );

  it('drops malformed values', () => {
    expect(parseSessionMap('{"a":"s1","b":2,"c":"","d":null}')).toEqual({ a: 's1' });
  });

  it('prunes mappings to sessions that no longer exist', () => {
    expect(pruneSessionMap({ a: 's1', b: 'gone', c: 's2' }, known)).toEqual({ a: 's1', c: 's2' });
  });
});

describe('expiredSessions', () => {
  it('returns sessions older than 2 hours', () => {
    const now = 10 * SESSION_MAX_AGE_MS;
    expect(
      expiredSessions(
        [
          { sessionId: 'old', createdAt: now - SESSION_MAX_AGE_MS - 1 },
          { sessionId: 'edge', createdAt: now - SESSION_MAX_AGE_MS },
          { sessionId: 'new', createdAt: now - 1000 },
        ],
        now,
      ),
    ).toEqual(['old']);
    expect(SESSION_MAX_AGE_MS).toBe(2 * 60 * 60 * 1000);
  });
});
