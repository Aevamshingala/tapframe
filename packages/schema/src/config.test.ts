import { describe, expect, it } from 'vitest';
import { Config } from './config.js';

describe('Config', () => {
  it('fills every default from an empty object, including nested ones', () => {
    expect(Config.parse({})).toEqual({
      device: 'pixel-8',
      look: 'android',
      startPath: '/',
      shims: {},
      seed: {
        networkPolicy: 'replay-only',
        liveHosts: [],
        ignoreParams: ['_', 't', 'timestamp', 'cacheBust'],
      },
      session: { maxMinutes: 10 },
      exclude: [],
      flutter: { wasm: false },
    });
  });

  it('applies nested defaults when nested objects are partial', () => {
    const c = Config.parse({ seed: { storage: 'demo/storage.json' }, session: {}, flutter: {} });
    expect(c.seed.storage).toBe('demo/storage.json');
    expect(c.seed.networkPolicy).toBe('replay-only');
    expect(c.seed.liveHosts).toEqual([]);
    expect(c.seed.ignoreParams).toEqual(['_', 't', 'timestamp', 'cacheBust']);
    expect(c.session.maxMinutes).toBe(10);
    expect(c.flutter.wasm).toBe(false);
  });

  it('accepts a full config', () => {
    const c = Config.parse({
      $schema: 'x',
      name: 'MommyColor',
      id: 'com.vaqnova.mommycolor',
      device: 'iphone-16',
      look: 'ios',
      startPath: '/home',
      statusBar: { style: 'light-content', background: '#000' },
      shims: { 'react-native-ble-plx': { mode: 'noop' } },
      seed: {
        storage: 'demo/storage.json',
        files: 'demo/files',
        network: 'demo/network.har',
        networkPolicy: 'replay-then-live',
        liveHosts: ['api.example.com'],
        ignoreParams: ['_'],
      },
      session: { maxMinutes: 5 },
      exclude: ['/settings/delete-account'],
      poster: 'demo/poster.webp',
      flutter: { wasm: true },
    });
    expect(c.look).toBe('ios');
    expect(c.shims['react-native-ble-plx']?.mode).toBe('noop');
    expect(c.poster).toBe('demo/poster.webp');
    expect(c.flutter.wasm).toBe(true);
  });

  it.each([
    ['bad look', { look: 'windows' }],
    ['bad status bar', { statusBar: { style: 'x', background: '#fff' } }],
    ['bad network policy', { seed: { networkPolicy: 'sometimes' } }],
    ['maxMinutes 0', { session: { maxMinutes: 0 } }],
    ['maxMinutes 61', { session: { maxMinutes: 61 } }],
    ['maxMinutes not int', { session: { maxMinutes: 2.5 } }],
    ['wasm not boolean', { flutter: { wasm: 'yes' } }],
    ['poster not string', { poster: 1 }],
    ['exclude not array', { exclude: '/x' }],
  ])('rejects %s', (_label, input) => {
    expect(Config.safeParse(input).success).toBe(false);
  });

  it('reports the field path of an error', () => {
    const r = Config.safeParse({ session: { maxMinutes: 0 } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['session', 'maxMinutes']);
  });
});
