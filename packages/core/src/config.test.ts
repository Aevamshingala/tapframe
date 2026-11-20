import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_FILE, loadConfig, parseConfig } from './config.js';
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
    expect(parseConfig(String.fromCharCode(0xfeff) + '{"device":"pixel-8"}').device).toBe(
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
