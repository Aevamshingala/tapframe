import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CoreError } from '@tapframe/core';
import { Config } from '@tapframe/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appInfoFromConfig,
  assertExpoInstalled,
  BARE_RN_WITHOUT_EXPO,
  checkToolchain,
  detectors,
  detectProject,
  expoNodeRange,
  isAllowlisted,
  readAppInfo,
  REGISTRY,
  scan,
  WEB_PACKAGES_FIX,
  type Runner,
} from './index.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-expo-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const write = async (path: string, content: string | object = '') => {
  const file = join(dir, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
};
const project = (dependencies: Record<string, string>, extra: object = {}) =>
  write('package.json', { name: 'app', dependencies, ...extra });
/** An installed package: node_modules/<name>/package.json plus the given files. */
const installed = async (
  name: string,
  files: Record<string, string | object> = {},
  pkg: object = {},
) => {
  await write(`node_modules/${name}/package.json`, { name, version: '1.0.0', ...pkg });
  for (const [path, content] of Object.entries(files))
    await write(`node_modules/${name}/${path}`, content);
};
const report = async (name: string, config?: Config) =>
  (await scan(dir, config)).find((r) => r.name === name);

describe('detect', () => {
  it('expo in dependencies → expo; react-native + react-native-web → react-native; else false', async () => {
    await project({ expo: '~58.0.0', 'react-native': '0.80.0' });
    expect(await detectProject(dir)).toBe('expo');
    await project({ 'react-native': '0.80.0', 'react-native-web': '0.21.0' });
    expect(await detectProject(dir)).toBe('react-native');
    await project({ 'react-native': '0.80.0' });
    expect(await detectProject(dir)).toBe(false);
    await project({}, { devDependencies: { expo: '1' } }); // only dependencies count
    expect(await detectProject(dir)).toBe(false);
  });

  it('no package.json → false; invalid JSON → unsupported-project with a fix', async () => {
    expect(await detectProject(dir)).toBe(false);
    await write('package.json', '{ nope');
    const err = await detectProject(dir).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CoreError);
    expect(err).toMatchObject({ code: 'unsupported-project' });
    expect((err as CoreError).fix).toContain('package.json');
  });

  it('the init detectors run in order expo, react-native and match one each', async () => {
    expect(detectors.map((d) => d.id)).toEqual(['expo', 'react-native']);
    await project({ 'react-native': '1', 'react-native-web': '1' });
    expect(await Promise.all(detectors.map((d) => d.detect(dir)))).toEqual([false, true]);
  });

  it('bare React Native needs the expo package installed (exit 3 message from the spec)', async () => {
    await project({ 'react-native': '1', 'react-native-web': '1' });
    expect(() => assertExpoInstalled(dir)).toThrow(BARE_RN_WITHOUT_EXPO);
    await installed('expo'); // installed, even if only indirectly
    expect(() => assertExpoInstalled(dir)).not.toThrow();
  });
});

describe('scan: one report per dependency, by the spec rules', () => {
  it('rule 1: registry → shimmed with the shim id (even when not installed)', async () => {
    await project({ 'expo-haptics': '1', '@react-native-async-storage/async-storage': '1' });
    expect(await report('expo-haptics')).toEqual({
      name: 'expo-haptics',
      status: 'shimmed',
      shim: 'haptics',
    });
    expect((await report('@react-native-async-storage/async-storage'))?.shim).toBe('storage');
    expect(Object.keys(REGISTRY)).toHaveLength(16); // the spec's module map
  });

  it('rule 2: web allowlist, exact names and @react-navigation/*', async () => {
    await project({ 'expo-router': '1', '@react-navigation/native': '1' });
    await installed('expo-router', { 'android/build.gradle': 'x' }); // the allowlist wins
    expect(await report('expo-router')).toEqual({ name: 'expo-router', status: 'web' });
    expect((await report('@react-navigation/native'))?.status).toBe('web');
    expect(isAllowlisted('@react-navigation/stack')).toBe(true);
    expect(isAllowlisted('@react-navigationx/stack')).toBe(false);
    expect(isAllowlisted('react-native-svg-extra')).toBe(false);
  });

  it('rule 3: *.web.js / *.web.ts anywhere in the package → web, even with native folders', async () => {
    await project({ 'lib-js': '1', 'lib-ts': '1', 'lib-tsx-only': '1' });
    await installed('lib-js', { 'lib/a/b/Thing.web.js': '', 'android/x.gradle': '' });
    await installed('lib-ts', { 'src/Thing.web.ts': '', 'ios/x.m': '' });
    await installed('lib-tsx-only', { 'src/Thing.web.tsx': '', 'ios/x.m': '' }); // not a spec pattern
    expect((await report('lib-js'))?.status).toBe('web');
    expect((await report('lib-ts'))?.status).toBe('web');
    expect((await report('lib-tsx-only'))?.status).toBe('blocking');
  });

  it('rule 3: web files inside a nested node_modules do not count', async () => {
    await project({ 'lib-a': '1' });
    await installed('lib-a', { 'node_modules/dep/x.web.js': '', 'android/x': '' });
    expect((await report('lib-a'))?.status).toBe('blocking');
  });

  it('rule 3: expo-module.config.json listing web → web', async () => {
    await project({ 'expo-thing': '1' });
    await installed('expo-thing', {
      'expo-module.config.json': { platforms: ['ios', 'android', 'web'] },
      'android/x': '',
    });
    expect((await report('expo-thing'))?.status).toBe('web');
  });

  it('rule 4: native android/ or ios/ folders → blocking, with the no-op fix', async () => {
    await project({ 'native-a': '1', 'native-i': '1' });
    await installed('native-a', { 'android/build.gradle': '' });
    await installed('native-i', { 'ios/Thing.m': '' });
    const a = await report('native-a');
    expect(a?.status).toBe('blocking');
    expect(a?.note).toContain('native android/ios code');
    expect(a?.note).toContain('"shims": { "native-a": { "mode": "noop" } }');
    expect((await report('native-i'))?.status).toBe('blocking');
  });

  it('rule 4: expo-module.config.json without web (or unreadable) → blocking', async () => {
    await project({ 'expo-native': '1', 'expo-broken': '1' });
    await installed('expo-native', {
      'expo-module.config.json': { platforms: ['ios', 'android'] },
    });
    await installed('expo-broken', { 'expo-module.config.json': '{ nope' });
    expect((await report('expo-native'))?.note).toContain('Expo module without web support');
    expect((await report('expo-broken'))?.status).toBe('blocking');
  });

  it('rule 4: shims.<pkg>.mode "noop" in the config → shimmed with the no-op shim', async () => {
    await project({ 'native-a': '1' });
    await installed('native-a', { 'android/build.gradle': '' });
    const config = Config.parse({ shims: { 'native-a': { mode: 'noop' } } });
    expect(await report('native-a', config)).toMatchObject({ status: 'shimmed', shim: 'noop' });
    // Another mode doesn't unblock it.
    const other = Config.parse({ shims: { 'native-a': { mode: 'sample' } } });
    expect((await report('native-a', other))?.status).toBe('blocking');
  });

  it('rule 5: anything else (pure JS) → web', async () => {
    await project({ 'date-fns': '1', '@scope/pure': '1' });
    await installed('date-fns', { 'index.js': '', 'lib/format.js': '' });
    await installed('@scope/pure', { 'index.js': '' });
    expect(await report('date-fns')).toEqual({ name: 'date-fns', status: 'web' });
    expect((await report('@scope/pure'))?.status).toBe('web');
  });

  it('the framework packages are ignored (M1.8-a), whatever they contain', async () => {
    const names = [
      'react',
      'react-dom',
      'react-native',
      'react-native-web',
      'expo',
      '@expo/metro-runtime',
    ];
    await project(Object.fromEntries(names.map((n) => [n, '1'])));
    await installed('react-native', { 'android/x': '', 'ios/x': '' });
    const reports = await scan(dir);
    expect(reports.map((r) => r.status)).toEqual(names.map(() => 'ignored'));
  });

  it('a dependency that is not installed → blocking, telling you to install', async () => {
    await project({ 'left-pad': '1' });
    expect(await report('left-pad')).toMatchObject({ status: 'blocking' });
    expect((await report('left-pad'))?.note).toContain('npm install');
  });

  it('only `dependencies`, in their order; no package.json → no reports', async () => {
    expect(await scan(dir)).toEqual([]);
    await project({ b: '1', 'expo-haptics': '1' }, { devDependencies: { vitest: '1' } });
    await installed('b');
    expect((await scan(dir)).map((r) => r.name)).toEqual(['b', 'expo-haptics']);
  });
});

describe('checkToolchain', () => {
  const ok: Runner = async () => ({ exitCode: 0, stdout: '58.0.0', stderr: '' });
  const webPackages = async () => {
    for (const p of ['react-dom', 'react-native-web', '@expo/metro-runtime']) await installed(p);
  };

  it('Node is checked against engines.node of the installed expo', async () => {
    await installed('expo', {}, { engines: { node: '^22.13.0' } });
    await webPackages();
    expect(await expoNodeRange(dir)).toBe('^22.13.0');
    expect(await checkToolchain(dir, { nodeVersion: 'v22.14.0', run: ok })).toEqual({ ok: true });
    const old = await checkToolchain(dir, { nodeVersion: 'v20.11.0', run: ok });
    expect(old).toEqual({
      ok: false,
      message:
        'Expo needs Node ^22.13.0; you have 20.11.0. Install a matching Node version and run tapframe build again.',
    });
  });

  it('no engines field, an invalid one, or no expo at all → >=20', async () => {
    expect(await expoNodeRange(dir)).toBe('>=20');
    await installed('expo');
    expect(await expoNodeRange(dir)).toBe('>=20');
    await installed('expo', {}, { engines: { node: 'not a range' } });
    expect(await expoNodeRange(dir)).toBe('>=20');
    await webPackages();
    expect((await checkToolchain(dir, { nodeVersion: 'v18.20.0', run: ok })).message).toContain(
      'Expo needs Node >=20; you have 18.20.0.',
    );
  });

  it('npx expo --version must succeed inside the project', async () => {
    await webPackages();
    const calls: [string, readonly string[], string][] = [];
    const failing: Runner = async (c, a, cwd) => (
      calls.push([c, a, cwd]),
      { exitCode: 1, stdout: '', stderr: '' }
    );
    const r = await checkToolchain(dir, { nodeVersion: 'v22.0.0', run: failing });
    expect(calls).toEqual([['npx', ['expo', '--version'], dir]]);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('npx expo --version failed');
    const throwing: Runner = async () => {
      throw new Error('ENOENT');
    };
    expect((await checkToolchain(dir, { nodeVersion: 'v22.0.0', run: throwing })).ok).toBe(false);
  });

  it('react-dom, react-native-web and @expo/metro-runtime must resolve from the project', async () => {
    await installed('react-dom');
    const r = await checkToolchain(dir, { nodeVersion: 'v22.0.0', run: ok });
    expect(r).toEqual({
      ok: false,
      message: `Missing for the web build: react-native-web, @expo/metro-runtime. ${WEB_PACKAGES_FIX}`,
    });
    expect(WEB_PACKAGES_FIX).toBe(
      'Run: npx expo install react-dom react-native-web @expo/metro-runtime',
    );
    // An indirect dependency (not in package.json) resolves too.
    await installed('react-native-web');
    await installed('@expo/metro-runtime');
    expect((await checkToolchain(dir, { nodeVersion: 'v22.0.0', run: ok })).ok).toBe(true);
  });
});

describe('readAppInfo', () => {
  const expoConfig = (stdout: string, exitCode = 0): Runner =>
    vi.fn(async () => ({ exitCode, stdout, stderr: 'boom' }));

  it('runs npx expo config --json --type public in the project', async () => {
    const run = expoConfig(JSON.stringify({ name: 'Demo', version: '2.1.0', slug: 'demo' }));
    expect(await readAppInfo(dir, run)).toEqual({ name: 'Demo', id: 'demo', version: '2.1.0' });
    expect(run).toHaveBeenCalledWith('npx', ['expo', 'config', '--json', '--type', 'public'], dir);
  });

  it('id: android.package, else ios.bundleIdentifier, else slug', () => {
    const base = { name: 'A', version: '1.0.0', slug: 's' };
    expect(
      appInfoFromConfig({
        ...base,
        android: { package: 'com.a' },
        ios: { bundleIdentifier: 'com.i' },
      })?.id,
    ).toBe('com.a');
    expect(appInfoFromConfig({ ...base, ios: { bundleIdentifier: 'com.i' } })?.id).toBe('com.i');
    expect(appInfoFromConfig(base)?.id).toBe('s');
    expect(appInfoFromConfig({ name: 'A' })).toBeNull();
    expect(appInfoFromConfig(null)).toBeNull();
  });

  it('tolerates notices printed before the JSON', async () => {
    const run = expoConfig(
      `Some notice\n${JSON.stringify({ name: 'N', slug: 'n', version: '1' })}`,
    );
    expect((await readAppInfo(dir, run)).name).toBe('N');
  });

  it('a failing command → toolchain-missing with its last lines; bad output or no id → errors with fixes', async () => {
    const fails = (p: Promise<unknown>) =>
      p.then(
        () => {
          throw new Error('expected readAppInfo to fail');
        },
        (e: unknown) => e as CoreError,
      );
    const failed = await fails(readAppInfo(dir, expoConfig('', 1)));
    expect(failed).toMatchObject({ code: 'toolchain-missing', details: ['boom'] });
    const garbage = await fails(readAppInfo(dir, expoConfig('not json')));
    expect(garbage.code).toBe('toolchain-missing');
    const noId = await fails(readAppInfo(dir, expoConfig('{"name":"x"}')));
    expect(noId.code).toBe('unsupported-project');
    expect(noId.fix).toBeTruthy();
  });
});
