import { describe, expect, expectTypeOf, it } from 'vitest';
import type * as zm from 'zod/mini';
import { minimalManifest } from './fixtures.test-helpers.js';
import { Hashes, Manifest } from './manifest.js';
import { HashesMini, ManifestMini } from './mini.js';

const base = minimalManifest();
const full = {
  ...base,
  device: { preset: 'ipad', orientation: 'landscape' },
  shims: { 'expo-camera': { shim: 'camera', mode: 'sample-photo', options: { n: 1 } } },
  seed: {
    storage: 'seed/storage.json',
    network: 'seed/network.har',
    networkPolicy: 'replay-then-live',
    liveHosts: ['api.test'],
    ignoreParams: ['x'],
  },
  session: { maxMinutes: 60 },
  startPath: '/home',
  exclude: ['/settings'],
  poster: 'poster.webp',
};

const set = (path: string, value: unknown) => {
  const copy = structuredClone(full) as Record<string, unknown>;
  const keys = path.split('.');
  let at = copy;
  for (const k of keys.slice(0, -1)) at = at[k] as Record<string, unknown>;
  if (value === undefined) delete at[keys.at(-1)!];
  else at[keys.at(-1)!] = value;
  return copy;
};

const cases: [string, unknown][] = [
  ['minimal (all defaults)', base],
  ['every field set', full],
  ['seed and session omitted', set('seed', undefined)],
  ['empty seed object', set('seed', {})],
  ['empty session object', set('session', {})],
  ['orientation omitted', set('device.orientation', undefined)],
  ['shim without options', set('shims', { a: { shim: 'noop' } })],
  ['format 2', set('format', 2)],
  ['format as string', set('format', '1')],
  ['id with a space', set('id', 'com.x y')],
  ['id with a slash', set('id', 'com/x')],
  ['empty name', set('name', '')],
  ['name of 60', set('name', 'x'.repeat(60))],
  ['name of 61', set('name', 'x'.repeat(61))],
  ['createdAt not a datetime', set('createdAt', '2026-11-20')],
  ['createdAt with offset', set('createdAt', '2026-11-20T10:00:00+05:30')],
  ['unknown framework', set('framework', 'ionic')],
  ['runtime native', set('runtime', 'native')],
  ['other entry', set('entry', 'index.html')],
  ['other basePath', set('basePath', '/')],
  ['bad orientation', set('device.orientation', 'upside')],
  ['device missing', set('device', undefined)],
  ['bad platformLook', set('platformLook', 'windows')],
  ['bad statusBar style', set('statusBar.style', 'dark')],
  ['statusBar missing background', set('statusBar', { style: 'dark-content' })],
  ['shim without id', set('shims', { a: { mode: 'x' } })],
  ['shims as array', set('shims', [])],
  ['bad network policy', set('seed.networkPolicy', 'offline')],
  ['liveHosts not strings', set('seed.liveHosts', [1])],
  ['maxMinutes 0', set('session.maxMinutes', 0)],
  ['maxMinutes 61', set('session.maxMinutes', 61)],
  ['maxMinutes 1.5', set('session.maxMinutes', 1.5)],
  ['startPath number', set('startPath', 1)],
  ['exclude not array', set('exclude', '/x')],
  ['poster number', set('poster', 1)],
  ['unknown extra key', { ...full, extra: true }],
  ['not an object', 'manifest'],
  ['null', null],
];

describe('ManifestMini agrees with Manifest', () => {
  it.each(cases)('%s', (_label, input) => {
    const a = Manifest.safeParse(input);
    const b = ManifestMini.safeParse(input);
    expect(b.success).toBe(a.success);
    if (a.success && b.success) expect(b.data).toEqual(a.data);
  });

  it('covers both outcomes', () => {
    const outcomes = cases.map(([, input]) => Manifest.safeParse(input).success);
    expect(outcomes.filter(Boolean).length).toBeGreaterThan(5);
    expect(outcomes.filter((x) => !x).length).toBeGreaterThan(20);
  });

  it('has the same output type', () => {
    expectTypeOf<zm.output<typeof ManifestMini>>().toEqualTypeOf<Manifest>();
  });
});

describe('HashesMini agrees with Hashes', () => {
  const hex = 'a'.repeat(64);
  it.each([
    [{ 'manifest.json': hex }],
    [{}],
    [{ a: 'A'.repeat(64) }],
    [{ a: hex.slice(1) }],
    [{ a: 1 }],
    [[hex]],
    [null],
  ])('%j', (input) => {
    expect(HashesMini.safeParse(input).success).toBe(Hashes.safeParse(input).success);
  });
});
