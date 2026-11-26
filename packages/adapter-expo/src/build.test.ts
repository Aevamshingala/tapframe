import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CoreError, type BuildContext } from '@tapframe/core';
import { Config } from '@tapframe/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  build,
  buildShimMap,
  createExpoAdapter,
  DEFAULT_STATUS_BAR,
  EXPORT_ARGS,
  EXPORT_ENV,
  OUT_DIR,
  patchAppJson,
  scan,
  statusBarFrom,
  urlsOutsideBase,
  verifyOutput,
  writeConfigOverride,
  writeMetroOverride,
  writeShimMap,
  type ExportRunner,
  type Runner,
} from './index.js';

const requireFresh = createRequire(import.meta.url);

let dir: string;
let work: string;
let shims: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-expo-build-'));
  work = join(dir, 'project', '.tapframe', 'build-test');
  shims = join(dir, 'rn-shims');
  await mkdir(work, { recursive: true });
  await mkdir(shims, { recursive: true });
  for (const id of ['haptics', 'filesystem', 'auth', 'noop'])
    await writeFile(join(shims, `${id}.js`), `// ${id}`);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const write = async (path: string, content: string | object = '') => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
};
const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as unknown;
const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

describe('build step 1: config override', () => {
  it('patchAppJson sets baseUrl and single output, inside `expo` when present, keeping the rest', () => {
    expect(
      patchAppJson({
        expo: { name: 'A', web: { favicon: 'f.png', output: 'server' }, experiments: { x: 1 } },
      }),
    ).toEqual({
      expo: {
        name: 'A',
        web: { favicon: 'f.png', output: 'single' },
        experiments: { x: 1, baseUrl: '/app' },
      },
    });
    expect(patchAppJson({ name: 'B' })).toEqual({
      name: 'B',
      experiments: { baseUrl: '/app' },
      web: { output: 'single' },
    });
    expect(patchAppJson({})).toEqual({
      expo: { experiments: { baseUrl: '/app' }, web: { output: 'single' } },
    });
  });

  it('only app.json: patches it in the workspace', async () => {
    await write(join(work, 'app.json'), { expo: { name: 'A', slug: 'a' } });
    expect(await writeConfigOverride(work)).toBe('app.json');
    expect(await readJson(join(work, 'app.json'))).toMatchObject({
      expo: { name: 'A', experiments: { baseUrl: '/app' }, web: { output: 'single' } },
    });
  });

  it('no config at all: writes an app.json with the two fields', async () => {
    await writeConfigOverride(work);
    expect(await readJson(join(work, 'app.json'))).toEqual({
      expo: { experiments: { baseUrl: '/app' }, web: { output: 'single' } },
    });
  });

  it('invalid app.json is an unsupported project', async () => {
    await write(join(work, 'app.json'), '{ nope');
    await expect(writeConfigOverride(work)).rejects.toMatchObject({ code: 'unsupported-project' });
  });

  it('app.config.js (CommonJS function): renamed, wrapped; the wrapper passes the context through', async () => {
    await write(
      join(work, 'app.config.js'),
      `module.exports = ({ config }) => ({ ...config, name: 'From JS', web: { favicon: 'f.png', output: 'server' } });`,
    );
    expect(await writeConfigOverride(work)).toBe('app.config.js');
    expect(await exists(join(work, 'app.config.user.js'))).toBe(true);
    const wrapper = requireFresh(join(work, 'app.config.js')) as (ctx: unknown) => unknown;
    expect(wrapper({ config: { slug: 'a' } })).toEqual({
      slug: 'a',
      name: 'From JS',
      web: { favicon: 'f.png', output: 'single' },
      experiments: { baseUrl: '/app' },
    });
  });

  it('app.config.js returning { expo }: the fields go inside expo', async () => {
    await write(join(work, 'app.config.js'), `module.exports = { expo: { name: 'E' } };`);
    await writeConfigOverride(work);
    const wrapper = requireFresh(join(work, 'app.config.js')) as (ctx: unknown) => unknown;
    expect(wrapper({})).toEqual({
      expo: { name: 'E', experiments: { baseUrl: '/app' }, web: { output: 'single' } },
    });
  });

  it('"type": "module" package: the wrapper is an ES module and loads an ESM user config', async () => {
    await write(join(work, 'package.json'), { type: 'module' });
    await write(join(work, 'app.config.js'), `export default { name: 'ESM', slug: 'esm' };`);
    await writeConfigOverride(work);
    const source = await readFile(join(work, 'app.config.js'), 'utf8');
    expect(source).toContain('export default withTapframe');
    const mod = (await import(pathToFileURL(join(work, 'app.config.js')).href)) as {
      default: (ctx: unknown) => unknown;
    };
    expect(mod.default({})).toEqual({
      name: 'ESM',
      slug: 'esm',
      experiments: { baseUrl: '/app' },
      web: { output: 'single' },
    });
  });

  it('app.config.ts keeps its extension: app.config.user.ts plus a wrapper app.config.ts', async () => {
    await write(join(work, 'app.config.ts'), `export default { name: 'TS' };`);
    expect(await writeConfigOverride(work)).toBe('app.config.ts');
    expect(await exists(join(work, 'app.config.user.ts'))).toBe(true);
    expect(await readFile(join(work, 'app.config.ts'), 'utf8')).toContain(
      JSON.stringify(join(work, 'app.config.user.ts')),
    );
  });
});

type Resolution = { type: string; filePath?: string };
type Context = {
  originModulePath: string;
  resolveRequest: (c: Context, m: string, p: string | null) => Resolution;
};
type MetroConfig = {
  watchFolders: string[];
  resolver: { resolveRequest: Context['resolveRequest']; other?: unknown };
  marker?: string;
};

describe('build step 2: Metro override (incl. R2)', () => {
  const shimMap = () => ({
    'expo-haptics': join(shims, 'haptics.js'),
    'expo-file-system': join(shims, 'filesystem.js'),
    '@react-native-google-signin/google-signin': join(shims, 'auth.js'),
  });
  const loadMetro = async (file = 'metro.config.js', defaults: unknown = {}) => {
    await writeShimMap(work, shimMap());
    const exported = requireFresh(join(work, file)) as (d: unknown) => Promise<MetroConfig>;
    return exported(defaults);
  };
  const fallback = vi.fn((_c: Context, m: string) => ({
    type: 'sourceFile',
    filePath: `metro:${m}`,
  }));
  const ctx = (origin: string): Context => ({ originModulePath: origin, resolveRequest: fallback });
  beforeEach(() => fallback.mockClear());

  it("keeps the app's config and resolver, adds the shims folder, swaps shimmed modules on web", async () => {
    const userResolver = vi.fn((c: Context, m: string, p: string | null) => ({
      type: 'sourceFile',
      filePath: `user:${m}:${p}:${c.originModulePath}`,
    }));
    globalThis.__userResolver = userResolver;
    await write(
      join(work, 'metro.config.js'),
      `module.exports = { marker: 'user', watchFolders: ['/w'], resolver: { other: 1, resolveRequest: (...a) => globalThis.__userResolver(...a) } };`,
    );
    expect(await writeMetroOverride(work, shims)).toBe('metro.config.js');
    expect(await exists(join(work, 'metro.config.user.js'))).toBe(true);
    const config = await loadMetro();
    expect(config.marker).toBe('user');
    expect(config.resolver.other).toBe(1);
    expect(config.watchFolders).toEqual(['/w', shims]);

    const appFile = join(work, 'app', 'index.tsx');
    const r = config.resolver.resolveRequest;
    expect(r(ctx(appFile), 'expo-haptics', 'web')).toEqual({
      type: 'sourceFile',
      filePath: join(shims, 'haptics.js'),
    });
    expect(r(ctx(appFile), 'expo-file-system/legacy', 'web').filePath).toBe(
      join(shims, 'filesystem.js'),
    );
    expect(r(ctx(appFile), '@react-native-google-signin/google-signin', 'web').filePath).toBe(
      join(shims, 'auth.js'),
    );
    // Not web, or not shimmed: the app's resolver, untouched.
    expect(r(ctx(appFile), 'expo-haptics', 'ios').filePath).toBe(
      `user:expo-haptics:ios:${appFile}`,
    );
    expect(r(ctx(appFile), 'react', 'web').filePath).toBe(`user:react:web:${appFile}`);
    expect(r(ctx(appFile), 'expo-haptics-extra', 'web').filePath).toContain(
      'user:expo-haptics-extra',
    );
  });

  it('R2: imports made by a shim file resolve as if from the project root', async () => {
    await writeMetroOverride(work, shims);
    await write(
      join(work, 'node_modules', 'expo', 'metro-config.js'),
      `module.exports = { getDefaultConfig: (root) => ({ marker: 'expo:' + root, resolver: {} }) };`,
    );
    const config = await loadMetro();
    const r = config.resolver.resolveRequest;
    r(ctx(join(shims, 'haptics.js')), 'react', 'web');
    expect(fallback).toHaveBeenLastCalledWith(
      expect.objectContaining({ originModulePath: join(work, 'package.json') }),
      'react',
      'web',
    );
    r(ctx(join(work, 'App.tsx')), 'react', 'web');
    expect(fallback).toHaveBeenLastCalledWith(
      expect.objectContaining({ originModulePath: join(work, 'App.tsx') }),
      'react',
      'web',
    );
    // A sibling folder whose name starts with the shims folder's isn't inside it.
    r(ctx(`${shims}-other${'/x.js'}`), 'react', 'web');
    expect(fallback.mock.lastCall?.[0].originModulePath).toBe(`${shims}-other/x.js`);
  });

  it("no metro.config: starts from the project's expo/metro-config getDefaultConfig", async () => {
    await write(
      join(work, 'node_modules', 'expo', 'metro-config.js'),
      `module.exports = { getDefaultConfig: (root) => ({ marker: 'expo:' + root, resolver: {} }) };`,
    );
    await writeMetroOverride(work, shims);
    expect(await exists(join(work, 'metro.config.user.js'))).toBe(false);
    expect((await loadMetro()).marker).toBe(`expo:${work}`);
  });

  it('a user config exporting a function gets the default config', async () => {
    await write(
      join(work, 'metro.config.js'),
      `module.exports = async (defaults) => ({ marker: 'fn:' + defaults.name, resolver: {} });`,
    );
    await writeMetroOverride(work, shims);
    expect((await loadMetro('metro.config.js', { name: 'd' })).marker).toBe('fn:d');
  });

  it('"type": "module": writes metro.config.cjs and loads an ESM user config', async () => {
    await write(join(work, 'package.json'), { type: 'module' });
    await write(join(work, 'metro.config.js'), `export default { marker: 'esm', resolver: {} };`);
    expect(await writeMetroOverride(work, shims)).toBe('metro.config.cjs');
    expect((await loadMetro('metro.config.cjs')).marker).toBe('esm');
  });
});

describe('build step 3: shim map', () => {
  it('maps every shimmed package to its prebuilt file; other statuses are skipped', async () => {
    const map = await buildShimMap(
      [
        { name: 'expo-haptics', status: 'shimmed', shim: 'haptics' },
        { name: 'expo-glass-effect', status: 'shimmed', shim: 'noop' },
        { name: 'expo-router', status: 'web' },
        { name: 'react', status: 'ignored' },
      ],
      shims,
    );
    expect(map).toEqual({
      'expo-haptics': join(shims, 'haptics.js'),
      'expo-glass-effect': join(shims, 'noop.js'),
    });
    const path = await writeShimMap(work, map);
    expect(path).toBe(join(work, '.tapframe', 'shim-map.json'));
    expect(await readJson(path)).toEqual(map);
  });

  it('a shim id with no prebuilt file stops the build (exit 3) with the noop fix', async () => {
    const error = await buildShimMap(
      [{ name: 'expo-sensors', status: 'shimmed', shim: 'sensors' }],
      shims,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CoreError);
    expect(error).toMatchObject({
      code: 'unsupported-project',
      details: ['expo-sensors: no prebuilt shim'],
    });
    expect((error as CoreError).fix).toContain('"mode": "noop"');
  });

  it('scan: mode "noop" in the config swaps a registry package to the no-op shim', async () => {
    await write(join(dir, 'p', 'package.json'), {
      dependencies: { 'expo-sensors': '1', 'expo-haptics': '1' },
    });
    const config = Config.parse({ shims: { 'expo-sensors': { mode: 'noop' } } });
    const reports = await scan(join(dir, 'p'), config);
    expect(reports).toContainEqual(
      expect.objectContaining({ name: 'expo-sensors', status: 'shimmed', shim: 'noop' }),
    );
    expect(reports).toContainEqual({ name: 'expo-haptics', status: 'shimmed', shim: 'haptics' });
  });
});

describe('web allowlist (M1.10-a)', () => {
  it('default-template packages that run on web in JS, without .web files, are allowlisted', async () => {
    const deps = [
      'react-native-worklets',
      'expo-splash-screen',
      'expo-symbols',
      'expo-glass-effect',
    ];
    await write(join(dir, 'p', 'package.json'), {
      dependencies: Object.fromEntries(deps.map((d) => [d, '1'])),
    });
    for (const d of deps) await write(join(dir, 'p', 'node_modules', d, 'ios', 'x.swift'), '');
    expect((await scan(join(dir, 'p'))).map((r) => r.status)).toEqual(['web', 'web', 'web', 'web']);
  });
});

describe('build step 6: output check', () => {
  it('urlsOutsideBase: script and link URLs must start with /app/; absolute and data: URLs are skipped', () => {
    expect(
      urlsOutsideBase(
        `<link rel="icon" href="/app/favicon.ico"><script src="/app/_expo/static/js/web/entry.js" defer></script>` +
          `<link href="https://fonts.example.com/a.css" rel="stylesheet"><link rel=icon href=data:image/png;base64,AA>` +
          `<a href="/not-checked">x</a>`,
      ),
    ).toEqual([]);
    expect(
      urlsOutsideBase(
        `<script src="/_expo/static/js/web/entry.js"></script><link href='favicon.ico'><script src=/app-x/a.js></script>`,
      ),
    ).toEqual(['/_expo/static/js/web/entry.js', 'favicon.ico', '/app-x/a.js']);
  });

  it('verifyOutput: no index.html, or URLs outside /app/, is a framework build failure (exit 5)', async () => {
    await expect(verifyOutput(join(work, 'none'))).rejects.toMatchObject({
      code: 'framework-build-failed',
    });
    await write(join(work, 'out', 'index.html'), '<script src="/_expo/a.js"></script>');
    await expect(verifyOutput(join(work, 'out'))).rejects.toMatchObject({
      code: 'framework-build-failed',
      details: ['/_expo/a.js'],
    });
    await write(join(work, 'out', 'index.html'), '<script src="/app/_expo/a.js"></script>');
    await expect(verifyOutput(join(work, 'out'))).resolves.toBeUndefined();
  });
});

describe('build step 7: status bar', () => {
  it('androidStatusBar wins; userInterfaceStyle dark → light text on black; else the defaults', () => {
    expect(statusBarFrom({})).toEqual(DEFAULT_STATUS_BAR);
    expect(statusBarFrom(null)).toEqual(DEFAULT_STATUS_BAR);
    expect(statusBarFrom({ userInterfaceStyle: 'automatic' })).toEqual(DEFAULT_STATUS_BAR);
    expect(statusBarFrom({ userInterfaceStyle: 'dark' })).toEqual({
      style: 'light-content',
      background: '#000000',
    });
    expect(
      statusBarFrom({
        userInterfaceStyle: 'dark',
        androidStatusBar: { barStyle: 'dark-content', backgroundColor: '#ffcc00' },
      }),
    ).toEqual({ style: 'dark-content', background: '#ffcc00' });
    expect(
      statusBarFrom({ androidStatusBar: { barStyle: 'weird', backgroundColor: ' ' } }),
    ).toEqual(DEFAULT_STATUS_BAR);
  });
});

describe('build (all steps, with fake expo commands)', () => {
  const projectDir = () => join(dir, 'project');
  const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
  const context = (config = Config.parse({})): BuildContext => ({
    projectDir: projectDir(),
    workDir: work,
    config,
    buildId: 'test',
    log,
  });
  const expoConfig: Runner = async () => ({
    exitCode: 0,
    stdout: 'notice\n' + JSON.stringify({ name: 'A', userInterfaceStyle: 'dark' }),
    stderr: '',
  });
  beforeEach(async () => {
    await write(join(projectDir(), 'package.json'), {
      dependencies: { expo: '1', 'expo-haptics': '1' },
    });
    await write(join(work, 'package.json'), { dependencies: { expo: '1', 'expo-haptics': '1' } });
    await write(join(work, 'app.json'), { expo: { name: 'A', slug: 'a' } });
    log.debug.mockClear();
  });

  it('writes the overrides and shim map, runs expo export with the env, and returns webDir + status bar', async () => {
    const exportRunner = vi.fn<ExportRunner>(async (_args, opts) => {
      opts.onLine?.('Exporting…');
      await write(
        join(opts.cwd, OUT_DIR, 'index.html'),
        '<script src="/app/_expo/entry.js"></script>',
      );
      return { exitCode: 0, stdout: 'done', stderr: '' };
    });
    const out = await build(context(), {
      shimsDir: shims,
      run: expoConfig,
      exportRunner,
      env: { PATH: 'p' },
    });
    expect(out).toEqual({
      webDir: join(work, OUT_DIR),
      statusBar: { style: 'light-content', background: '#000000' },
    });
    const [args, opts] = exportRunner.mock.calls[0]!;
    expect(args).toEqual(EXPORT_ARGS);
    expect(opts.cwd).toBe(work);
    expect(opts.env).toEqual({ PATH: 'p', ...EXPORT_ENV });
    expect(log.debug).toHaveBeenCalledWith('Exporting…');
    expect(await readJson(join(work, '.tapframe', 'shim-map.json'))).toEqual({
      'expo-haptics': join(shims, 'haptics.js'),
    });
    expect(await exists(join(work, 'metro.config.js'))).toBe(true);
    expect(await readJson(join(work, 'app.json'))).toMatchObject({
      expo: { experiments: { baseUrl: '/app' } },
    });
  });

  it('expo export failing is exit 5 with its last 40 lines', async () => {
    const lines = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n');
    const exportRunner: ExportRunner = async () => ({ exitCode: 1, stdout: lines, stderr: 'boom' });
    const error = (await build(context(), { shimsDir: shims, run: expoConfig, exportRunner }).catch(
      (e: unknown) => e,
    )) as CoreError;
    expect(error.code).toBe('framework-build-failed');
    expect(error.details).toHaveLength(40);
    expect(error.details.at(-1)).toBe('boom');
  });

  it('createExpoAdapter wires build with its deps', async () => {
    const exportRunner: ExportRunner = async (_a, opts) => {
      await write(join(opts.cwd, OUT_DIR, 'index.html'), '<script src="/app/a.js"></script>');
      return { exitCode: 0, stdout: '', stderr: '' };
    };
    const adapter = createExpoAdapter({ shimsDir: shims, run: expoConfig, exportRunner });
    expect(adapter.id).toBe('expo');
    expect((await adapter.build(context())).webDir).toBe(join(work, OUT_DIR));
  });
});

declare global {
  var __userResolver: unknown;
}
