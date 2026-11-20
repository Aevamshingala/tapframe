import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_DEFAULTS_NOTICE, CONFIG_FILE, loadConfig, parseConfig } from './config.js';
import type { CoreError } from './errors.js';
import { tempDir } from './test-helpers.js';

function error(fn: () => unknown): CoreError {
  try {
    fn();
  } catch (e) {
    return e as CoreError;
  }
  throw new Error('expected an error');
}

describe('config loader', () => {
  it('returns the defaults when the project has no config', async () => {
    const dir = await tempDir();
    const loaded = await loadConfig(dir);
    expect(loaded.found).toBe(false);
    expect(loaded.path).toBe(join(dir, CONFIG_FILE));
    expect(loaded.config.device).toBe('pixel-8');
    expect(loaded.config.seed.networkPolicy).toBe('replay-only');
    expect(loaded.warnings).toEqual([]);
  });

  it('loads and applies defaults to a config file', async () => {
    const dir = await tempDir();
    await writeFile(
      join(dir, CONFIG_FILE),
      JSON.stringify({ look: 'ios', exclude: ['/settings'] }),
    );
    const { config, found } = await loadConfig(dir);
    expect(found).toBe(true);
    expect(config.look).toBe('ios');
    expect(config.exclude).toEqual(['/settings']);
    expect(config.session.maxMinutes).toBe(10);
  });

  it('accepts a UTF-8 BOM', () => {
    expect(parseConfig(String.fromCharCode(0xfeff) + '{"device":"pixel-8"}').config.device).toBe(
      'pixel-8',
    );
  });

  it('reports invalid JSON with a fix', () => {
    const e = error(() => parseConfig('{ "device": '));
    expect(e.code).toBe('invalid-config');
    expect(e.message).toMatch(/isn't valid JSON/);
    expect(e.fix).toMatch(/tapframe init/);
  });

  it('lists every invalid field by path, with a fix', () => {
    const e = error(() =>
      parseConfig(
        JSON.stringify({ look: 'windows', session: { maxMinutes: 90 }, seed: { liveHosts: [1] } }),
      ),
    );
    expect(e.code).toBe('invalid-config');
    expect(e.message).toMatch(/3 invalid fields/);
    expect(e.details.map((d) => d.split(':')[0])).toEqual([
      'look',
      'seed.liveHosts[0]',
      'session.maxMinutes',
    ]);
    expect(e.fix).toMatch(/tapframe\.config\.json/);
  });

  it('rejects a config that is not an object', () => {
    const e = error(() => parseConfig('[]'));
    expect(e.code).toBe('invalid-config');
    expect(e.details[0]).toMatch(/^\(root\):/);
  });
});

describe('config unknown keys', () => {
  const warn = (value: unknown) => parseConfig(JSON.stringify(value)).warnings;

  it('prints the defaults notice text the CLI shows when no config exists', () => {
    expect(CONFIG_DEFAULTS_NOTICE).toBe(
      'No tapframe.config.json found, using defaults. Run `tapframe init` to customize.',
    );
  });

  it('gives no warnings for a config with only known keys', () => {
    expect(
      warn({
        $schema: 'x',
        device: 'pixel-8',
        statusBar: { style: 'dark-content', background: '#fff' },
        shims: { 'expo-camera': { mode: 'sample-photo', options: { anything: 1 } } },
        seed: { network: 'a.har', liveHosts: [] },
        session: { maxMinutes: 5 },
        flutter: { wasm: true },
      }),
    ).toEqual([]);
  });

  it('warns about a typo with a suggestion and still parses the rest', () => {
    const { config, warnings } = parseConfig(JSON.stringify({ devcie: 'ipad', look: 'ios' }));
    expect(warnings).toEqual([
      "Unknown key 'devcie' in tapframe.config.json, did you mean 'device'?",
    ]);
    expect(config.device).toBe('pixel-8');
    expect(config.look).toBe('ios');
  });

  it.each([
    [{ seed: { netwrok: 'a.har' } }, 'seed.netwrok', 'seed.network'],
    [{ session: { maxMinute: 5 } }, 'session.maxMinute', 'session.maxMinutes'],
    [
      { statusBar: { style: 'dark-content', background: '#fff', backgroud: '#000' } },
      'statusBar.backgroud',
      'statusBar.background',
    ],
    [{ flutter: { wsam: true } }, 'flutter.wsam', 'flutter.wasm'],
    [
      { shims: { 'expo-camera': { mdoe: 'x' } } },
      'shims.expo-camera.mdoe',
      'shims.expo-camera.mode',
    ],
    [{ Device: 'pixel-8' }, 'Device', 'device'],
  ])('checks nested objects: %j', (value, name, suggestion) => {
    expect(warn(value)).toEqual([
      `Unknown key '${name}' in tapframe.config.json, did you mean '${suggestion}'?`,
    ]);
  });

  it('warns without a suggestion when nothing is close', () => {
    expect(warn({ banana: 1, seed: { zzz: 1 } })).toEqual([
      "Unknown key 'banana' in tapframe.config.json; it is ignored.",
      "Unknown key 'seed.zzz' in tapframe.config.json; it is ignored.",
    ]);
  });

  it('does not check free-form maps (shim options)', () => {
    expect(warn({ shims: { x: { options: { devcie: 1 } } } })).toEqual([]);
  });

  it('returns warnings from loadConfig', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, CONFIG_FILE), '{"lok":"ios"}');
    expect((await loadConfig(dir)).warnings).toEqual([
      "Unknown key 'lok' in tapframe.config.json, did you mean 'look'?",
    ]);
  });
});
