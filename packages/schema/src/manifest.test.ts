import { describe, expect, it } from 'vitest';
import { minimalManifest } from './fixtures.test-helpers.js';
import { Hashes, Manifest, SeedStorage } from './manifest.js';

describe('Manifest', () => {
  it('accepts a minimal manifest and applies every default, including nested ones', () => {
    const m = Manifest.parse(minimalManifest());
    expect(m.device.orientation).toBe('portrait');
    expect(m.seed).toEqual({
      networkPolicy: 'replay-only',
      liveHosts: [],
      ignoreParams: ['_', 't', 'timestamp', 'cacheBust'],
    });
    expect(m.session).toEqual({ maxMinutes: 10 });
    expect(m.startPath).toBe('/');
    expect(m.exclude).toEqual([]);
    expect(m.poster).toBeUndefined();
  });

  it('applies nested defaults when seed and session are partially given', () => {
    const m = Manifest.parse(
      minimalManifest({ seed: { network: 'seed/network.har' }, session: {} }),
    );
    expect(m.seed.network).toBe('seed/network.har');
    expect(m.seed.networkPolicy).toBe('replay-only');
    expect(m.seed.ignoreParams).toEqual(['_', 't', 'timestamp', 'cacheBust']);
    expect(m.session.maxMinutes).toBe(10);
  });

  it('keeps given values over defaults', () => {
    const m = Manifest.parse(
      minimalManifest({
        seed: { networkPolicy: 'live', liveHosts: ['api.example.com'], ignoreParams: ['v'] },
        session: { maxMinutes: 60 },
        exclude: ['/settings/delete-account'],
        startPath: '/home',
      }),
    );
    expect(m.seed.networkPolicy).toBe('live');
    expect(m.seed.liveHosts).toEqual(['api.example.com']);
    expect(m.seed.ignoreParams).toEqual(['v']);
    expect(m.session.maxMinutes).toBe(60);
    expect(m.exclude).toEqual(['/settings/delete-account']);
    expect(m.startPath).toBe('/home');
  });

  it('does not share default arrays between parses', () => {
    const a = Manifest.parse(minimalManifest());
    a.seed.ignoreParams.push('mutated');
    const b = Manifest.parse(minimalManifest());
    expect(b.seed.ignoreParams).not.toContain('mutated');
  });

  it('accepts shim entries with mode and options', () => {
    const m = Manifest.parse(
      minimalManifest({
        shims: {
          'expo-camera': { shim: 'camera', mode: 'sample-photo', options: { webcam: true } },
        },
      }),
    );
    expect(m.shims['expo-camera']?.shim).toBe('camera');
  });

  it.each([
    ['format 2', { format: 2 }],
    ['id with spaces', { id: 'com.example app' }],
    ['id with slash', { id: 'com/example' }],
    ['empty name', { name: '' }],
    ['name over 60 chars', { name: 'x'.repeat(61) }],
    ['non-ISO createdAt', { createdAt: '20 Nov 2026' }],
    ['unknown framework', { framework: 'ionic' }],
    ['runtime other than web', { runtime: 'native' }],
    ['wrong entry', { entry: 'index.html' }],
    ['wrong basePath', { basePath: '/' }],
    ['bad orientation', { device: { preset: 'pixel-8', orientation: 'upside-down' } }],
    ['unknown platformLook', { platformLook: 'windows' }],
    ['bad status bar style', { statusBar: { style: 'dark', background: '#fff' } }],
    ['shim without shim id', { shims: { 'expo-haptics': { mode: 'x' } } }],
    ['bad network policy', { seed: { networkPolicy: 'sometimes' } }],
    ['maxMinutes 0', { session: { maxMinutes: 0 } }],
    ['maxMinutes 61', { session: { maxMinutes: 61 } }],
    ['maxMinutes not int', { session: { maxMinutes: 1.5 } }],
    ['exclude not array', { exclude: '/settings' }],
  ])('rejects %s', (_label, overrides) => {
    expect(Manifest.safeParse(minimalManifest(overrides as never)).success).toBe(false);
  });

  it.each(['format', 'id', 'name', 'version', 'buildId', 'createdAt', 'shims', 'statusBar'])(
    'rejects a manifest missing %s',
    (key) => {
      const input = minimalManifest() as Record<string, unknown>;
      delete input[key];
      expect(Manifest.safeParse(input).success).toBe(false);
    },
  );

  it('has no fonts or resetOnReload fields (removed by C5/C15)', () => {
    expect(Object.keys(Manifest.shape)).not.toContain('fonts');
    expect(Object.keys(Manifest.shape.session.unwrap().shape)).not.toContain('resetOnReload');
  });
});

describe('SeedStorage', () => {
  it('accepts the three optional string maps', () => {
    expect(
      SeedStorage.parse({
        localStorage: { theme: 'dark' },
        storage: { count: '3' },
        secureStorage: { token: 'abc' },
      }),
    ).toBeTruthy();
    expect(SeedStorage.parse({})).toEqual({});
  });

  it('rejects non-string values', () => {
    expect(SeedStorage.safeParse({ storage: { count: 3 } }).success).toBe(false);
  });
});

describe('Hashes', () => {
  const hex = 'a'.repeat(64);

  it('accepts path → lowercase hex sha256', () => {
    expect(Hashes.parse({ 'manifest.json': hex, 'app/index.html': hex })).toBeTruthy();
    expect(Hashes.parse({})).toEqual({});
  });

  it.each([['A'.repeat(64)], ['a'.repeat(63)], ['g'.repeat(64)], [42]])(
    'rejects the hash %j',
    (hash) => {
      expect(Hashes.safeParse({ 'app/index.html': hash }).success).toBe(false);
    },
  );

  it('rejects a non-object', () => {
    expect(Hashes.safeParse([hex]).success).toBe(false);
  });
});
