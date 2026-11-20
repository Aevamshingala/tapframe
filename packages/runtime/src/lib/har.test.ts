import { describe, expect, it } from 'vitest';
import {
  EMPTY_SHA256,
  harKey,
  harOrigins,
  indexHar,
  isLiveHost,
  MISS_BODY,
  normalizeUrl,
  planRequest,
  sha256Hex,
  takeReplay,
  usesHar,
  type HarEntry,
} from './har.js';

const IGNORE = ['_', 't', 'timestamp', 'cacheBust'];

function entry(
  method: string,
  url: string,
  response: Partial<HarEntry['response']> = {},
  postText?: string,
): HarEntry {
  return {
    request: { method, url, ...(postText !== undefined ? { postData: { text: postText } } : {}) },
    response: { status: 200, headers: [], content: { text: '' }, ...response },
  };
}
const har = (...entries: unknown[]) => ({ log: { version: '1.2', entries } });
const text = (body: Uint8Array | null) => (body ? new TextDecoder().decode(body) : null);

describe('normalizeUrl', () => {
  it('sorts query params by name, then value, and drops the fragment', () => {
    expect(normalizeUrl('https://api.test/a?b=2&a=1&b=1#frag', IGNORE)).toBe(
      'https://api.test/a?a=1&b=1&b=2',
    );
  });

  it('removes ignoreParams (the defaults and custom ones)', () => {
    expect(normalizeUrl('https://api.test/a?_=1&t=2&timestamp=3&cacheBust=4&q=x', IGNORE)).toBe(
      'https://api.test/a?q=x',
    );
    expect(normalizeUrl('https://api.test/a?nonce=9&q=x', ['nonce'])).toBe(
      'https://api.test/a?q=x',
    );
    expect(normalizeUrl('https://api.test/a?_=1', IGNORE)).toBe('https://api.test/a');
  });

  it('treats equivalent encodings and the default port the same', () => {
    expect(normalizeUrl('https://API.test:443/a?q=a%20b', IGNORE)).toBe(
      normalizeUrl('https://api.test/a?q=a+b', IGNORE),
    );
  });
});

describe('harKey', () => {
  it('uppercases the method and adds no body hash for GET, DELETE etc.', () => {
    expect(harKey('get', 'https://api.test/x?b=1&a=2', IGNORE)).toBe(
      'GET https://api.test/x?a=2&b=1',
    );
    expect(harKey('DELETE', 'https://api.test/x', IGNORE, 'abc')).toBe('DELETE https://api.test/x');
  });

  it.each(['POST', 'PUT', 'PATCH'])('adds the body sha256 for %s', async (method) => {
    const hash = await sha256Hex('{"a":1}');
    expect(harKey(method, 'https://api.test/x', IGNORE, hash)).toBe(
      `${method} https://api.test/x ${hash}`,
    );
    expect(harKey(method, 'https://api.test/x', IGNORE)).toBe(
      `${method} https://api.test/x ${EMPTY_SHA256}`,
    );
  });

  it('sha256Hex matches the known empty-input digest', async () => {
    expect(await sha256Hex('')).toBe(EMPTY_SHA256);
    expect(await sha256Hex(new Uint8Array(0))).toBe(EMPTY_SHA256);
  });
});

describe('indexHar + takeReplay', () => {
  it('replays repeated identical requests in order, then repeats the last', async () => {
    const index = await indexHar(
      har(
        entry('GET', 'https://api.test/n', { content: { text: 'one' } }),
        entry('GET', 'https://api.test/n?_=123', { content: { text: 'two' } }),
        entry('GET', 'https://api.test/other', { content: { text: 'other' } }),
      ),
      IGNORE,
    );
    const counters = new Map<string, number>();
    const key = harKey('GET', 'https://api.test/n?_=999', IGNORE);
    expect(text(takeReplay(index, counters, key)!.body)).toBe('one');
    expect(text(takeReplay(index, counters, key)!.body)).toBe('two');
    expect(text(takeReplay(index, counters, key)!.body)).toBe('two');
    // Other keys keep their own position.
    expect(
      text(takeReplay(index, counters, harKey('GET', 'https://api.test/other', IGNORE))!.body),
    ).toBe('other');
  });

  it('returns undefined for a key that was not recorded', async () => {
    const index = await indexHar(har(entry('GET', 'https://api.test/a')), IGNORE);
    expect(
      takeReplay(index, new Map(), harKey('GET', 'https://api.test/b', IGNORE)),
    ).toBeUndefined();
  });

  it('keys POST entries by the sha256 of their body, matching the worker key', async () => {
    const index = await indexHar(
      har(
        entry('POST', 'https://api.test/login', { content: { text: 'alice' } }, '{"u":"alice"}'),
        entry('POST', 'https://api.test/login', { content: { text: 'bob' } }, '{"u":"bob"}'),
        entry('POST', 'https://api.test/ping', { content: { text: 'pong' } }),
      ),
      IGNORE,
    );
    const counters = new Map<string, number>();
    const bob = harKey('POST', 'https://api.test/login', IGNORE, await sha256Hex('{"u":"bob"}'));
    expect(text(takeReplay(index, counters, bob)!.body)).toBe('bob');
    const ping = harKey(
      'POST',
      'https://api.test/ping',
      IGNORE,
      await sha256Hex(new Uint8Array(0)),
    );
    expect(text(takeReplay(index, counters, ping)!.body)).toBe('pong');
  });

  it('keeps status, statusText and headers, minus pseudo and encoding headers', async () => {
    const index = await indexHar(
      har(
        entry('GET', 'https://api.test/h', {
          status: 201,
          statusText: 'Created',
          headers: [
            { name: ':status', value: '201' },
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Content-Encoding', value: 'gzip' },
            { name: 'content-length', value: '999' },
            { name: 'Set-Cookie', value: 'a=b' },
            { name: 'X-Custom', value: '1' },
          ],
          content: { text: '{"ok":true}' },
        }),
      ),
      IGNORE,
    );
    const r = takeReplay(index, new Map(), harKey('GET', 'https://api.test/h', IGNORE))!;
    expect(r.status).toBe(201);
    expect(r.statusText).toBe('Created');
    expect(r.headers).toEqual([
      ['Content-Type', 'application/json'],
      ['X-Custom', '1'],
    ]);
    expect(text(r.body)).toBe('{"ok":true}');
  });

  it('decodes base64 bodies to bytes', async () => {
    const index = await indexHar(
      har(
        entry('GET', 'https://cdn.test/p.bin', {
          content: { text: 'AAEC/w==', encoding: 'base64' },
        }),
      ),
      IGNORE,
    );
    const r = takeReplay(index, new Map(), harKey('GET', 'https://cdn.test/p.bin', IGNORE))!;
    expect(r.body).toEqual(new Uint8Array([0, 1, 2, 255]));
  });

  it.each([204, 205, 304])('gives status %i a null body', async (status) => {
    const index = await indexHar(
      har(entry('GET', 'https://api.test/e', { status, content: { text: 'x' } })),
      IGNORE,
    );
    expect(
      takeReplay(index, new Map(), harKey('GET', 'https://api.test/e', IGNORE))!.body,
    ).toBeNull();
  });

  it('skips entries that cannot be replayed and malformed input', async () => {
    const index = await indexHar(
      har(
        entry('GET', 'https://api.test/blocked', { status: 0 }),
        entry('GET', 'https://api.test/info', { status: 101 }),
        entry('GET', 'not a url'),
        { request: { method: 'GET' } },
        null,
        entry('GET', 'https://api.test/ok'),
      ),
      IGNORE,
    );
    expect([...index.keys()]).toEqual(['GET https://api.test/ok']);
    expect((await indexHar(null, IGNORE)).size).toBe(0);
    expect((await indexHar({ log: {} }, IGNORE)).size).toBe(0);
  });

  it('is never undefined for an empty body', async () => {
    const index = await indexHar(
      har({ request: { method: 'GET', url: 'https://api.test/x' }, response: { status: 200 } }),
      IGNORE,
    );
    expect(takeReplay(index, new Map(), 'GET https://api.test/x')!.body).toEqual(new Uint8Array(0));
  });
});

describe('miss policy', () => {
  it('has the spec 503 body', () => {
    expect(JSON.parse(MISS_BODY)).toEqual({ error: 'tapframe: response not recorded' });
  });

  it('replay-only replays recorded requests and never goes live', () => {
    expect(planRequest('https://api.test/x', 'replay-only', ['api.test'], true)).toBe('replay');
    expect(planRequest('https://api.test/x', 'replay-only', ['api.test'], false)).toBe('miss');
  });

  it('replay-then-live replays first, then goes live only for listed hosts', () => {
    const p = 'replay-then-live';
    expect(planRequest('https://api.test/x', p, ['api.test'], true)).toBe('replay');
    expect(planRequest('https://api.test/x', p, ['api.test'], false)).toBe('live');
    expect(planRequest('https://other.test/x', p, ['api.test'], false)).toBe('miss');
    expect(planRequest('https://api.test/x', p, [], false)).toBe('miss');
  });

  it('live ignores the HAR: listed hosts always go live, others miss (M1.2-a)', () => {
    expect(usesHar('live')).toBe(false);
    expect(usesHar('replay-only')).toBe(true);
    expect(usesHar('replay-then-live')).toBe(true);
    expect(planRequest('https://api.test/x', 'live', ['api.test'], true)).toBe('live');
    expect(planRequest('https://other.test/x', 'live', ['api.test'], true)).toBe('miss');
  });

  it('never treats a wildcard entry as a match (M1.2-b)', () => {
    expect(isLiveHost('https://a.example.com/x', ['*.example.com'])).toBe(false);
    expect(isLiveHost('https://a.example.com/x', ['https://*.example.com'])).toBe(false);
    expect(isLiveHost('https://a.example.com/x', ['*'])).toBe(false);
    expect(planRequest('https://a.example.com/x', 'live', ['*.example.com'], false)).toBe('miss');
  });

  it('matches hosts with and without port, and origins', () => {
    expect(isLiveHost('http://localhost:8080/a', ['localhost:8080'])).toBe(true);
    expect(isLiveHost('http://localhost:8080/a', ['localhost'])).toBe(true);
    expect(isLiveHost('http://localhost:8080/a', ['localhost:9090'])).toBe(false);
    expect(isLiveHost('https://api.test/a', ['https://api.test'])).toBe(true);
    expect(isLiveHost('http://api.test/a', ['https://api.test'])).toBe(false);
    expect(isLiveHost('https://api.test/a', ['API.TEST'])).toBe(true);
    expect(isLiveHost('https://evilapi.test/a', ['api.test'])).toBe(false);
  });
});

describe('harOrigins', () => {
  it('lists unique http(s) origins, sorted', () => {
    expect(
      harOrigins(
        har(
          entry('GET', 'https://b.test/1'),
          entry('POST', 'https://a.test:8443/2'),
          entry('GET', 'https://b.test/3?x=1'),
          entry('GET', 'http://c.test/'),
          entry('GET', 'data:text/plain,hi'),
          entry('GET', 'not a url'),
        ),
      ),
    ).toEqual(['http://c.test', 'https://a.test:8443', 'https://b.test']);
    expect(harOrigins(undefined)).toEqual([]);
  });
});
