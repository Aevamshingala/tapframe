import { describe, expect, it } from 'vitest';
import { buildCsp, connectSources, isSource } from './csp.js';

const directives = (csp: string) =>
  Object.fromEntries(csp.split('; ').map((d) => [d.split(' ')[0], d]));

describe('buildCsp', () => {
  it('matches the spec policy with only self when there is no HAR or live host', () => {
    expect(buildCsp([], [])).toBe(
      "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; " +
        "style-src 'self' 'unsafe-inline' https:; img-src * data: blob:; font-src * data:; " +
        "connect-src 'self'; frame-src 'none'; worker-src 'self' blob:",
    );
  });

  it('adds every HAR origin and live host to connect-src (C1)', () => {
    const csp = buildCsp(
      ['https://api.fixture.test', 'https://cdn.test:8443'],
      ['live.test', 'localhost:8080'],
    );
    expect(directives(csp)['connect-src']).toBe(
      "connect-src 'self' https://api.fixture.test https://cdn.test:8443 live.test localhost:8080",
    );
  });

  it('lists a source only once', () => {
    expect(directives(buildCsp(['https://a.test'], ['https://a.test']))['connect-src']).toBe(
      "connect-src 'self' https://a.test",
    );
  });

  it('drops values that could inject directives or are not host sources', () => {
    const csp = buildCsp(
      ['https://a.test; script-src *', "'unsafe-eval'", 'https://a.test/path', 'ftp://x.test'],
      ['b.test c.test', '*', ''],
    );
    expect(directives(csp)['connect-src']).toBe("connect-src 'self'");
    expect(csp.split('; ')).toHaveLength(8);
  });

  it('never adds unsafe-eval', () => {
    // 'wasm-unsafe-eval' is in the spec; the plain 'unsafe-eval' keyword must not be.
    expect(buildCsp(['https://a.test'], ['b.test'])).not.toContain("'unsafe-eval'");
  });
});

describe('connectSources (least privilege per policy)', () => {
  const har = ['https://rec.test'];
  const live = ['live.test'];
  it('replay-only allows only HAR origins', () => {
    expect(connectSources('replay-only', har, live)).toEqual({ harOrigins: har, liveHosts: [] });
  });
  it('live allows only live hosts', () => {
    expect(connectSources('live', har, live)).toEqual({ harOrigins: [], liveHosts: live });
  });
  it('replay-then-live allows both', () => {
    expect(connectSources('replay-then-live', har, live)).toEqual({
      harOrigins: har,
      liveHosts: live,
    });
  });
});

describe('isSource', () => {
  it.each([
    'api.test',
    'https://api.test',
    'http://localhost:4280',
    '*.example.com',
    'https://*.example.com',
    '127.0.0.1:8080',
  ])('accepts %s', (s) => expect(isSource(s)).toBe(true));
  it.each(['', '*', 'a b', 'a;b', "'self'", 'https://a.test/x', 'javascript:alert(1)', 'https://'])(
    'rejects %j',
    (s) => expect(isSource(s)).toBe(false),
  );
});
