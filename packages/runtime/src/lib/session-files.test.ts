import { CLIENT_SCRIPTS } from '@tapframe/core';
import { Manifest } from '@tapframe/schema';
import { describe, expect, it } from 'vitest';
import {
  bindSessionScript,
  SESSION_SCRIPT_TAG,
  contentType,
  internalKey,
  isHtml,
  parseStorage,
  planSession,
  sessionScript,
  type SessionBoot,
} from './session-files.js';

const ORIGIN = 'http://localhost:4281';
const enc = (s: string) => new TextEncoder().encode(s);
const har = {
  log: {
    entries: [{ request: { method: 'GET', url: 'https://api.test/x' }, response: { status: 200 } }],
  },
};

function manifest(seed: Record<string, unknown> = {}) {
  return Manifest.parse({
    format: 1,
    id: 'a',
    name: 'A',
    version: '1',
    buildId: 'b',
    createdAt: '2026-11-20T10:00:00.000Z',
    cliVersion: '0',
    framework: 'expo',
    runtime: 'web',
    entry: 'app/index.html',
    basePath: '/app/',
    device: { preset: 'pixel-8' },
    platformLook: 'android',
    statusBar: { style: 'dark-content', background: '#fff' },
    shims: {},
    seed: { storage: 'seed/storage.json', network: 'seed/network.har', ...seed },
  });
}

const files = new Map([
  ['app/index.html', enc('<html>')],
  ['app/assets/a b.png', new Uint8Array([1])],
  ['seed/files/cat.jpg', new Uint8Array([2])],
  ['seed/storage.json', enc('{"localStorage":{"k":"v","n":1},"storage":[],"other":{}}')],
  ['seed/network.har', enc(JSON.stringify(har))],
  ['poster.webp', new Uint8Array([3])],
]);

describe('planSession', () => {
  it('caches app/** and seed/files/** only, with content types', () => {
    const plan = planSession(ORIGIN, manifest(), files);
    expect(plan.writes.map((w) => [w.key, w.contentType])).toEqual([
      [`${ORIGIN}/app/index.html`, 'text/html; charset=utf-8'],
      [`${ORIGIN}/app/assets/a%20b.png`, 'image/png'],
      [`${ORIGIN}/__seed/files/cat.jpg`, 'image/jpeg'],
    ]);
  });

  it('parses the storage seed, keeping only string maps', () => {
    expect(planSession(ORIGIN, manifest(), files).storage).toEqual({ localStorage: { k: 'v' } });
  });

  it('keeps the HAR and its origins for replay policies', () => {
    const plan = planSession(ORIGIN, manifest(), files);
    expect(plan.har).toEqual(har);
    expect(plan.net).toEqual({
      policy: 'replay-only',
      liveHosts: [],
      ignoreParams: ['_', 't', 'timestamp', 'cacheBust'],
      harOrigins: ['https://api.test'],
    });
  });

  it('drops the HAR entirely in live mode (M1.2-a)', () => {
    const plan = planSession(
      ORIGIN,
      manifest({ networkPolicy: 'live', liveHosts: ['live.test'] }),
      files,
    );
    expect(plan.har).toBeNull();
    expect(plan.net.harOrigins).toEqual([]);
    expect(plan.net.liveHosts).toEqual(['live.test']);
  });

  it('copes with missing or broken seed files', () => {
    const plan = planSession(
      ORIGIN,
      manifest(),
      new Map([
        ['app/index.html', enc('x')],
        ['seed/network.har', enc('{')],
      ]),
    );
    expect(plan.storage).toEqual({});
    expect(plan.har).toBeNull();
    expect(plan.net.harOrigins).toEqual([]);
  });
});

describe('internal keys', () => {
  it('live under /__seed/<sessionId>/, which the router never serves', () => {
    expect(internalKey(ORIGIN, 'sess_0123456789abcdef', 'boot.json')).toBe(
      `${ORIGIN}/__seed/sess_0123456789abcdef/boot.json`,
    );
  });
});

describe('bindSessionScript', () => {
  it('matches the tag the build injects', () => {
    expect(CLIENT_SCRIPTS.startsWith(SESSION_SCRIPT_TAG)).toBe(true);
  });

  it('gives session.js a per-session URL and leaves everything else alone', () => {
    const html = `<html><head>${CLIENT_SCRIPTS}</head><body><script src="/app/x.js"></script></body></html>`;
    expect(bindSessionScript(html, 'sess_0123456789abcdef')).toBe(
      '<html><head><script src="/__tapframe/session.js?s=sess_0123456789abcdef"></script>' +
        '<script src="/__tapframe/client.js"></script></head><body><script src="/app/x.js"></script></body></html>',
    );
    expect(bindSessionScript('<p>no client</p>', 'sess_0123456789abcdef')).toBe('<p>no client</p>');
  });
});

describe('sessionScript', () => {
  it('assigns the boot object as JSON that cannot break out of the expression', () => {
    const boot = {
      sessionId: 's',
      manifest: manifest(),
      storage: { localStorage: { evil: '"; alert(1); "</script>' + String.fromCharCode(0x2028) } },
      device: 'pixel-8',
      platformLook: 'android',
      playerOrigin: 'http://localhost:4280',
      timings: { unzipHashMs: 1, cacheWriteMs: 2 },
    } satisfies SessionBoot;
    const script = sessionScript(boot);
    const window: { __tapframe_boot?: unknown } = {};
    new Function('window', script)(window);
    expect(window.__tapframe_boot).toEqual(boot);
  });
});

describe('content types', () => {
  it.each([
    ['a.HTML', 'text/html; charset=utf-8'],
    ['a.wasm', 'application/wasm'],
    ['a.woff2', 'font/woff2'],
    ['noext', 'application/octet-stream'],
    ['a.unknown', 'application/octet-stream'],
  ])('%s → %s', (path, type) => expect(contentType(path)).toBe(type));

  it('isHtml', () => {
    expect(isHtml('text/html; charset=utf-8')).toBe(true);
    expect(isHtml('application/json')).toBe(false);
    expect(isHtml(null)).toBe(false);
  });

  it('parseStorage ignores non-objects', () => {
    expect(parseStorage(enc('[]'))).toEqual({});
    expect(parseStorage(undefined)).toEqual({});
  });
});
