import { describe, expect, it } from 'vitest';
import { appCacheKey, routeRequest, seedFileCacheKey, type RouteRequest } from './routing.js';

const ORIGIN = 'http://localhost:4281';

function req(url: string, init: Partial<RouteRequest> = {}): RouteRequest {
  return {
    url: url.startsWith('/') ? ORIGIN + url : url,
    method: 'GET',
    mode: 'cors',
    destination: '',
    ...init,
  };
}
const nav = (url: string) =>
  req(url, { mode: 'navigate', destination: 'document', accept: 'text/html' });

describe('routeRequest: routing table rows', () => {
  it.each([
    '/runtime.html',
    '/runtime.html?v=1.0.0&reset=1',
    '/runtime.js',
    '/__tapframe/client.js',
    '/__tapframe/fonts/Roboto-Regular.woff2',
    '/__tapframe/samples/photo.jpg',
  ])('GET %s → runtime asset, with or without a session', (path) => {
    expect(routeRequest(req(path), ORIGIN, true)).toEqual({ kind: 'runtime-asset' });
    expect(routeRequest(req(path), ORIGIN, false)).toEqual({ kind: 'runtime-asset' });
  });

  it('GET /runtime.html as a navigation without a session → runtime asset', () => {
    expect(routeRequest(nav('/runtime.html'), ORIGIN, false)).toEqual({ kind: 'runtime-asset' });
  });

  it('GET /__tapframe/session.js → generated session script', () => {
    expect(routeRequest(req('/__tapframe/session.js'), ORIGIN, true)).toEqual({
      kind: 'session-js',
    });
  });

  it('GET /__seed/files/** → seed file cache lookup, no fallback', () => {
    expect(
      routeRequest(req('/__seed/files/photos/cat.jpg', { destination: 'image' }), ORIGIN, true),
    ).toEqual({
      kind: 'seed-file',
      cacheKey: `${ORIGIN}/__seed/files/photos/cat.jpg`,
    });
  });

  it('GET /app/** subresource → cache lookup, miss is a 404 (no fallback)', () => {
    expect(
      routeRequest(
        req('/app/_expo/static/js/web/entry.js?x=1', { destination: 'script' }),
        ORIGIN,
        true,
      ),
    ).toEqual({
      kind: 'app',
      cacheKey: `${ORIGIN}/app/_expo/static/js/web/entry.js`,
    });
  });

  it('GET /app/** navigation → cache lookup with the index.html fallback', () => {
    expect(routeRequest(nav('/app/explore?__s=s1'), ORIGIN, true)).toEqual({
      kind: 'app',
      cacheKey: `${ORIGIN}/app/explore`,
      fallbackKey: `${ORIGIN}/app/index.html`,
    });
    expect(routeRequest(nav('/app'), ORIGIN, true)).toMatchObject({
      fallbackKey: `${ORIGIN}/app/index.html`,
    });
  });

  it('GET /app/** with Accept: text/html (not a navigation) → also falls back', () => {
    const r = routeRequest(
      req('/app/settings', { accept: 'text/html,application/xhtml+xml' }),
      ORIGIN,
      true,
    );
    expect(r).toMatchObject({ kind: 'app', fallbackKey: `${ORIGIN}/app/index.html` });
  });

  it.each(['image', 'font', 'style'])(
    'cross-origin GET with destination %s → network',
    (destination) => {
      expect(
        routeRequest(req('https://fonts.gstatic.com/x.woff2', { destination }), ORIGIN, true),
      ).toEqual({
        kind: 'network',
      });
    },
  );

  it.each([
    ['GET fetch', req('https://api.test/items')],
    ['GET script', req('https://cdn.test/lib.js', { destination: 'script' })],
    ['POST image', req('https://api.test/upload', { method: 'POST', destination: 'image' })],
    ['PUT', req('https://api.test/items/1', { method: 'PUT' })],
  ])('other cross-origin requests (%s) → HAR replay', (_label, r) => {
    expect(routeRequest(r, ORIGIN, true)).toEqual({ kind: 'har' });
  });
});

describe('routeRequest: no session', () => {
  it('navigations get runtime.html', () => {
    expect(routeRequest(nav('/app/explore'), ORIGIN, false)).toEqual({ kind: 'runtime-html' });
    expect(routeRequest(nav('/'), ORIGIN, false)).toEqual({ kind: 'runtime-html' });
  });

  it.each([
    '/app/index.html',
    '/__tapframe/session.js',
    '/__seed/files/a.jpg',
    'https://api.test/x',
  ])('other requests (%s) get 404', (url) => {
    expect(routeRequest(req(url), ORIGIN, false)).toEqual({ kind: 'not-found' });
  });
});

describe('routeRequest: same-origin requests outside the table', () => {
  it.each([
    req('/favicon.ico'),
    req('/'),
    req('/application/x'), // not /app/
    req('/app/api', { method: 'POST' }),
    req('/runtime.js', { method: 'POST' }),
  ])('→ 404 (%j)', (r) => {
    expect(routeRequest(r, ORIGIN, true)).toEqual({ kind: 'not-found' });
  });

  it('does not let dot segments escape /app/', () => {
    expect(routeRequest(req('/app/../runtime.html'), ORIGIN, true)).toEqual({
      kind: 'runtime-asset',
    });
    expect(routeRequest(req('/app/%2e%2e/secret'), ORIGIN, true)).toEqual({ kind: 'not-found' });
  });
});

describe('cache keys', () => {
  it.each(['app/index.html', 'app/assets/a b.png', 'app/assets/ünï.png', 'app/x(1)&y=2.js'])(
    'the key written for %s is the key the router looks up',
    (zipPath) => {
      const written = appCacheKey(ORIGIN, zipPath);
      const route = routeRequest(req(written), ORIGIN, true);
      expect(route).toMatchObject({ kind: 'app', cacheKey: written });
    },
  );

  it('maps seed/files/** to /__seed/files/**', () => {
    const written = seedFileCacheKey(ORIGIN, 'seed/files/photos/a b.jpg');
    expect(written).toBe(`${ORIGIN}/__seed/files/photos/a%20b.jpg`);
    expect(routeRequest(req(written), ORIGIN, true)).toEqual({
      kind: 'seed-file',
      cacheKey: written,
    });
  });

  it('refuses paths outside app/ or seed/files/', () => {
    expect(() => appCacheKey(ORIGIN, 'seed/storage.json')).toThrow();
    expect(() => seedFileCacheKey(ORIGIN, 'seed/network.har')).toThrow();
  });
});
