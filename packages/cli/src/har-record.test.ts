import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CliError } from './errors.js';
import {
  compactEntries,
  entryFromReport,
  entryKey,
  harDocument,
  isHarDocument,
  MAX_BODY_BYTES,
  parseHosts,
  Recording,
  type HarEntry,
} from './har-record.js';

const IGNORE = ['_', 't', 'timestamp', 'cacheBust'];
const NOW = () => new Date('2026-12-07T10:00:00.000Z');

const report = (over: Record<string, unknown> = {}) => ({
  method: 'GET',
  url: 'https://api.test/hello?b=2&a=1',
  requestHeaders: [
    { name: 'accept', value: 'application/json' },
    { name: 'authorization', value: 'Bearer abcdefghijklmnopqrstuvwxyz' },
    { name: 'x-trace', value: '1' },
  ],
  status: 200,
  statusText: 'OK',
  responseHeaders: [
    { name: 'content-type', value: 'application/json' },
    { name: 'x-api-key', value: 'k-123456789' },
    { name: 'set-cookie', value: 'a=b' },
  ],
  content: { text: '{"message":"hi"}', mimeType: 'application/json' },
  startedDateTime: '2026-12-07T09:00:00.000Z',
  time: 12.4,
  ...over,
});

const entry = (r: ReturnType<typeof entryFromReport>): HarEntry => {
  if (r.kind !== 'entry') throw new Error(`expected an entry, got ${JSON.stringify(r)}`);
  return r.entry;
};

describe('parseHosts (--hosts)', () => {
  it('accepts hosts, host:port and origins, comma or space separated, normalised and deduplicated', () => {
    expect(
      parseHosts(' API.test, localhost:8080  https://Auth.test/ http://[::1]:9000,api.test'),
    ).toEqual(['api.test', 'localhost:8080', 'https://auth.test', 'http://[::1]:9000']);
  });

  it.each([
    ['', 'needs at least one host'],
    [' , ', 'needs at least one host'],
    ['*.example.com', 'wildcards'],
    ['https://*.example.com', 'wildcards'],
    ['api.test/path', "isn't a host"],
    ['https://api.test/path', "isn't a host"],
    ['https://u:p@api.test', "isn't a host"],
    ['ftp://api.test', "isn't a host"],
    ['https://api.test?x=1', "isn't a host"],
    ['api.test:0', "isn't a host"],
    ['api.test:70000', "isn't a host"],
    ['-bad.test', "isn't a host"],
    ['user@api.test', "isn't a host"],
  ])('refuses %j (exit 2)', (value, message) => {
    try {
      parseHosts(value);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(CliError);
      expect((error as CliError).exitCode).toBe(2);
      expect((error as CliError).message).toContain('--hosts');
      expect((error as CliError).message).toContain(message);
    }
  });

  it('caps the list at 50 hosts', () => {
    const many = Array.from({ length: 51 }, (_, i) => `h${i}.test`).join(',');
    expect(() => parseHosts(many)).toThrow(/limit is 50/);
  });
});

describe('entryFromReport', () => {
  it('builds a HAR 1.2 entry; keeps only Content-Type/Accept from the request; drops SEC-R3 headers', () => {
    const r = entryFromReport(report(), ['api.test'], NOW);
    const e = entry(r);
    expect(e.request).toEqual({
      method: 'GET',
      url: 'https://api.test/hello?b=2&a=1',
      httpVersion: 'HTTP/1.1',
      headers: [{ name: 'accept', value: 'application/json' }],
      queryString: [
        { name: 'b', value: '2' },
        { name: 'a', value: '1' },
      ],
      cookies: [],
      headersSize: -1,
      bodySize: 0,
    });
    expect(e.response.headers).toEqual([{ name: 'content-type', value: 'application/json' }]);
    expect(e.response.cookies).toEqual([]);
    expect(e.response.content).toEqual({
      size: 16,
      mimeType: 'application/json',
      text: '{"message":"hi"}',
    });
    expect(e.startedDateTime).toBe('2026-12-07T09:00:00.000Z');
    expect(e.time).toBe(12);
    // authorization isn't a kept request header, so only the response headers count as removed.
    expect(r.kind === 'entry' && r.removed.removedHeaders).toEqual({
      'x-api-key': 1,
      'set-cookie': 1,
    });
    expect(JSON.stringify(e)).not.toMatch(/Bearer|k-123456789|a=b/);
  });

  it('keeps POST bodies (the replay key hashes them); drops an empty GET body', () => {
    const post = entry(
      entryFromReport(
        report({ method: 'post', postData: { mimeType: 'application/json', text: '{"q":1}' } }),
        ['api.test'],
      ),
    );
    expect(post.request.method).toBe('POST');
    expect(post.request.postData).toEqual({ mimeType: 'application/json', text: '{"q":1}' });
    expect(post.request.bodySize).toBe(7);
    const get = entry(entryFromReport(report({ postData: { text: '' } }), ['api.test']));
    expect(get.request.postData).toBeUndefined();
    const emptyPost = entry(
      entryFromReport(report({ method: 'POST', postData: { text: '' } }), ['api.test']),
    );
    expect(emptyPost.request.postData).toEqual({ mimeType: '', text: '' });
  });

  it('keeps base64 bodies with their decoded size', () => {
    const e = entry(
      entryFromReport(
        report({ content: { text: 'AAEC', encoding: 'base64', mimeType: 'image/png' } }),
        ['api.test'],
      ),
    );
    expect(e.response.content).toEqual({
      size: 3,
      mimeType: 'image/png',
      text: 'AAEC',
      encoding: 'base64',
    });
  });

  it('falls back to now for a bad start time and 0 for a bad duration', () => {
    const e = entry(
      entryFromReport(report({ startedDateTime: 'yesterday', time: -1 }), ['api.test'], NOW),
    );
    expect(e.startedDateTime).toBe(NOW().toISOString());
    expect(e.time).toBe(0);
  });

  it('rejects hosts that are not listed, even when the page sends them', () => {
    expect(entryFromReport(report(), ['other.test'])).toEqual({
      kind: 'rejected',
      reason: 'host not listed',
    });
    expect(entryFromReport(report({ url: 'https://evilapi.test/x' }), ['api.test']).kind).toBe(
      'rejected',
    );
    expect(entryFromReport(report(), ['https://api.test']).kind).toBe('entry');
    expect(entryFromReport(report(), ['http://api.test']).kind).toBe('rejected');
  });

  it.each([
    ['not an object', 'x'],
    ['a bad method', { ...report(), method: 'GET X' }],
    ['a bad URL', { ...report(), url: 'not a url' }],
    ['a non-http URL', { ...report(), url: 'data:text/plain,hi' }],
    ['credentials in the URL', { ...report(), url: 'https://u:p@api.test/x' }],
    ['bad headers', { ...report(), responseHeaders: [{ name: 'a b', value: 'x' }] }],
    [
      'a header with a line break',
      { ...report(), responseHeaders: [{ name: 'a', value: 'x\r\ny: z' }] },
    ],
    ['headers that are not a list', { ...report(), requestHeaders: 'accept: x' }],
    ['a bad body encoding', { ...report(), content: { text: 'x', encoding: 'gzip' } }],
    ['bad base64', { ...report(), content: { text: '***', encoding: 'base64' } }],
    ['a bad request body', { ...report(), postData: { text: 1 } }],
    ['an unknown skip reason', { ...report(), skipped: 'whatever' }],
  ])('rejects %s', (_, value) => {
    expect(entryFromReport(value, ['api.test']).kind).toBe('rejected');
  });

  it('reports why a listed request was skipped, with a safe label (no query)', () => {
    for (const skipped of [
      'opaque',
      'too-large',
      'unreadable',
      'body-unavailable',
      'network-error',
    ]) {
      const r = entryFromReport(
        { method: 'POST', url: 'https://api.test/upload?token=secret123', skipped },
        ['api.test'],
      );
      expect(r).toMatchObject({ kind: 'skipped', label: 'POST https://api.test/upload' });
    }
    expect(entryFromReport(report({ status: 101 }), ['api.test'])).toMatchObject({
      kind: 'skipped',
      reason: expect.stringContaining('101'),
    });
    expect(
      entryFromReport(report({ content: { text: 'x'.repeat(MAX_BODY_BYTES + 1) } }), ['api.test']),
    ).toMatchObject({ kind: 'skipped', reason: expect.stringContaining('larger') });
  });
});

describe('Recording', () => {
  it('keeps entries, sums removed headers, and stops at its limits', () => {
    const rec = new Recording(['api.test'], NOW, { entries: 2, bytes: 1_000_000 });
    expect(rec.add(report()).kind).toBe('entry');
    expect(rec.add(report({ url: 'https://elsewhere.test/' })).kind).toBe('rejected');
    expect(rec.add(report()).kind).toBe('entry');
    expect(rec.add(report())).toEqual({ kind: 'full' });
    expect(rec.entries).toHaveLength(2);
    expect(rec.removed.removedHeaders).toEqual({ 'x-api-key': 2, 'set-cookie': 2 });
    const small = new Recording(['api.test'], NOW, { entries: 10, bytes: 100 });
    expect(small.add(report())).toEqual({ kind: 'full' });
  });
});

describe('entryKey and compactEntries (the runtime replay keys)', () => {
  const e = (url: string, text: string, method = 'GET', body?: string) =>
    entry(
      entryFromReport(
        report({
          method,
          url,
          content: { text },
          ...(body !== undefined ? { postData: { text: body } } : {}),
        }),
        ['api.test'],
      ),
    );

  it('uses the same key as replay: sorted query, ignoreParams dropped, body hash for POST', () => {
    expect(entryKey(e('https://api.test/a?b=1&a=2&_=9', 'x'), IGNORE)).toBe(
      'GET https://api.test/a?a=2&b=1',
    );
    const hash = createHash('sha256').update('{"u":1}').digest('hex');
    expect(entryKey(e('https://api.test/a', 'x', 'POST', '{"u":1}'), IGNORE)).toBe(
      `POST https://api.test/a ${hash}`,
    );
    expect(entryKey({ request: { method: 'GET', url: 'nope' } }, IGNORE)).toBeNull();
    expect(entryKey('x', IGNORE)).toBeNull();
  });

  it('drops only trailing identical responses per key, so replay is unchanged', () => {
    const a1 = e('https://api.test/n?_=1', 'A');
    const a2 = e('https://api.test/n?_=2', 'A'); // same key: `_` is ignored
    const b = e('https://api.test/n', 'B');
    const b2 = e('https://api.test/n?t=5', 'B');
    const other = e('https://api.test/o', 'A');
    expect(compactEntries([a1, a2, other, b, b2], IGNORE)).toEqual([a1, a2, other, b]);
    expect(compactEntries([a1, a2], IGNORE)).toEqual([a1]);
    expect(compactEntries([a1, b, a2], IGNORE)).toEqual([a1, b, a2]);
  });

  it('keeps POSTs with different bodies apart, and entries it cannot key', () => {
    const p1 = e('https://api.test/p', 'A', 'POST', '1');
    const p2 = e('https://api.test/p', 'A', 'POST', '2');
    const odd = { request: { method: 'GET' } };
    expect(compactEntries([p1, p2, odd, odd], IGNORE)).toEqual([p1, p2, odd, odd]);
  });
});

describe('harDocument / isHarDocument', () => {
  it('writes HAR 1.2 with the CLI as creator, or keeps an existing document’s other fields', () => {
    expect(harDocument([1], '1.2.3')).toEqual({
      log: { version: '1.2', creator: { name: 'tapframe record', version: '1.2.3' }, entries: [1] },
    });
    const base = {
      log: { version: '1.2', creator: { name: 'Chrome' }, pages: [], entries: [0] },
      x: 1,
    };
    expect(harDocument([0, 1], '1', base)).toEqual({
      log: { version: '1.2', creator: { name: 'Chrome' }, pages: [], entries: [0, 1] },
      x: 1,
    });
  });

  it('recognises a HAR by its log.entries list', () => {
    expect(isHarDocument({ log: { entries: [] } })).toBe(true);
    for (const v of [null, [], {}, { log: {} }, { log: { entries: {} } }])
      expect(isHarDocument(v)).toBe(false);
  });
});
