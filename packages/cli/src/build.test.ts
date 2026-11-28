import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  CLIENT_SCRIPTS,
  CoreError,
  unpack,
  type BuildContext,
  type ModuleReport,
} from '@tapframe/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from './cli.js';
import { SHIMS_DIR } from './assets.js';
import {
  newBuildId,
  outputFileName,
  projectPath,
  type BuildAdapter,
  type BuildAdapters,
} from './commands/build.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-build-'));
  await write('package.json', { name: 'app', dependencies: { expo: '1', 'expo-haptics': '1' } });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const write = async (path: string, content: string | object = '') => {
  const file = join(dir, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
};

const strFromU8 = (b: Uint8Array) => new TextDecoder().decode(b);
const HTML =
  '<!doctype html><html><head><meta charset="utf-8"></head><body><script src="/app/_expo/entry.js"></script></body></html>';

function fakeAdapter(over: Partial<BuildAdapter> = {}) {
  const contexts: BuildContext[] = [];
  const adapter: BuildAdapter = {
    detectProject: async () => 'expo',
    assertExpoInstalled: () => {},
    checkToolchain: async () => ({ ok: true }),
    readAppInfo: async () => ({ name: 'Demo App', id: 'com.example.demo', version: '1.2.3' }),
    scan: async (): Promise<ModuleReport[]> => [
      { name: 'expo', status: 'ignored' },
      { name: 'expo-haptics', status: 'shimmed', shim: 'haptics' },
      { name: 'expo-router', status: 'web' },
    ],
    build: async (ctx) => {
      contexts.push(ctx);
      const webDir = join(ctx.workDir, '.tapframe', 'out');
      await mkdir(join(webDir, '_expo'), { recursive: true });
      await writeFile(join(webDir, 'index.html'), HTML);
      await writeFile(join(webDir, '_expo', 'entry.js'), 'console.log(1)');
      return { webDir, statusBar: { style: 'light-content', background: '#000000' } };
    },
    ...over,
  };
  return { adapter, contexts };
}

async function cli(argv: string[], adapter: BuildAdapters = fakeAdapter().adapter) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(
    argv,
    {
      cwd: dir,
      stdout: { write: (t: string) => out.push(t) },
      stderr: { write: (t: string) => err.push(t) },
      env: {},
    },
    { buildAdapter: adapter },
  );
  return { code, out: out.join(''), err: err.join('') };
}

const built = async (sub = 'dist') => {
  const files = await readdir(join(dir, sub));
  expect(files).toHaveLength(1);
  return { name: files[0]!, ...unpack(new Uint8Array(await readFile(join(dir, sub, files[0]!)))) };
};
const workspaces = async () => readdir(join(dir, '.tapframe')).catch(() => [] as string[]);

describe('tapframe build: the pipeline', () => {
  it('builds a .tapframe the core reader accepts, with the manifest, client scripts and app files', async () => {
    const { adapter, contexts } = fakeAdapter();
    const r = await cli(['build'], adapter);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(
      /✔ Built dist[\\/]com\.example\.demo-1\.2\.3-[0-9a-z]{8}\.tapframe \(\d+ KB\)/,
    );

    const file = await built();
    expect(file.name).toMatch(/^com\.example\.demo-1\.2\.3-[0-9a-z]{8}\.tapframe$/);
    expect(file.manifest).toMatchObject({
      format: 1,
      id: 'com.example.demo',
      name: 'Demo App',
      version: '1.2.3',
      framework: 'expo',
      runtime: 'web',
      entry: 'app/index.html',
      basePath: '/app/',
      device: { preset: 'pixel-8' },
      platformLook: 'android',
      statusBar: { style: 'light-content', background: '#000000' },
      shims: { 'expo-haptics': { shim: 'haptics' } },
      seed: { networkPolicy: 'replay-only', liveHosts: [] },
      startPath: '/',
      exclude: [],
    });
    expect(file.manifest.buildId).toBe(contexts[0]!.buildId);
    expect(file.manifest.buildId).toHaveLength(26);
    expect(file.name).toContain(file.manifest.buildId.slice(-8).toLowerCase());
    expect([...file.files.keys()]).toEqual(['app/_expo/entry.js', 'app/index.html']);
    expect(strFromU8(file.files.get('app/index.html')!)).toContain(
      `<meta charset="utf-8">${CLIENT_SCRIPTS}`,
    );
    // The adapter got the workspace inside the project; it's deleted afterwards.
    expect(contexts[0]!.workDir).toBe(join(dir, '.tapframe', `build-${contexts[0]!.buildId}`));
    expect(contexts[0]!.projectDir).toBe(dir);
    expect(await workspaces()).toEqual([]);
  });

  it('config and flags: name/id/device/look/statusBar/shim options/exclude, --out, --zip-ext, --keep-temp', async () => {
    await write('tapframe.config.json', {
      name: 'Configured',
      id: 'com.example.configured',
      device: 'iphone-15',
      statusBar: { style: 'dark-content', background: '#ff0000' },
      shims: { 'expo-haptics': { mode: 'sample', options: { strength: 2 } } },
      exclude: ['/admin'],
      startPath: '/home',
      session: { maxMinutes: 5 },
    });
    const r = await cli([
      'build',
      '--out',
      'out/demos',
      '--look',
      'ios',
      '--device',
      'pixel-8',
      '--zip-ext',
      '--keep-temp',
    ]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Kept the build folder');
    const file = await built('out/demos');
    expect(file.name).toMatch(/^com\.example\.configured-1\.2\.3-[0-9a-z]{8}\.tapframe\.zip$/);
    expect(file.manifest).toMatchObject({
      name: 'Configured',
      id: 'com.example.configured',
      device: { preset: 'pixel-8' },
      platformLook: 'ios',
      statusBar: { style: 'dark-content', background: '#ff0000' },
      shims: { 'expo-haptics': { shim: 'haptics', mode: 'sample', options: { strength: 2 } } },
      exclude: ['/admin'],
      startPath: '/home',
      session: { maxMinutes: 5 },
    });
    expect(await workspaces()).toHaveLength(1);
  });

  it('packs seeds (storage, network, files) and the poster under their zip paths', async () => {
    await write('demo/storage.json', { storage: { theme: 'dark' } });
    await write('demo/network.har', { log: { version: '1.2', entries: [] } });
    await write('demo/files/photos/cat.jpg', 'jpg');
    await write('demo/poster.webp', 'webp');
    await write('tapframe.config.json', {
      seed: { storage: 'demo/storage.json', network: 'demo/network.har', files: 'demo/files' },
      poster: 'demo/poster.webp',
    });
    expect((await cli(['build'])).code).toBe(0);
    const file = await built();
    expect([...file.files.keys()]).toEqual(
      expect.arrayContaining([
        'seed/storage.json',
        'seed/network.har',
        'seed/files/photos/cat.jpg',
        'poster.webp',
      ]),
    );
    expect(file.manifest).toMatchObject({
      seed: { storage: 'seed/storage.json', network: 'seed/network.har' },
      poster: 'poster.webp',
    });
  });

  it('prints the SEC-R3 findings as warnings, never the values', async () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    await write('demo/network.har', {
      log: {
        version: '1.2',
        entries: [
          {
            request: {
              method: 'GET',
              url: 'https://api.example.com/me',
              headers: [{ name: 'Authorization', value: `Bearer ${jwt}` }],
            },
            response: { status: 200, headers: [], content: { text: '{}' } },
          },
        ],
      },
    });
    await write('demo/storage.json', { storage: { token: jwt } });
    await write('tapframe.config.json', {
      seed: { storage: 'demo/storage.json', network: 'demo/network.har' },
    });
    const r = await cli(['build']);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/authorization/i);
    expect(r.err).toMatch(/seed\/storage\.json/);
    expect(r.err + r.out).not.toContain(jwt);
    const har = strFromU8((await built()).files.get('seed/network.har')!);
    expect(har).not.toContain(jwt);
  });
});

describe('tapframe build: Flutter (M2.3)', () => {
  it('the first adapter that detects the project builds it; framework flutter, no node_modules link', async () => {
    await write('node_modules/x/package.json', { name: 'x' });
    const expo = fakeAdapter({ detectProject: async () => false });
    let linked: boolean | undefined;
    const flutter = fakeAdapter({
      detectProject: async () => 'flutter',
      scan: async () => [
        { name: 'flutter', status: 'ignored', note: 'Flutter SDK package' },
        { name: 'image_picker', status: 'shimmed', shim: 'camera' },
      ],
      build: async (ctx) => {
        linked = (await readdir(ctx.workDir)).includes('node_modules');
        const webDir = join(ctx.workDir, 'build', 'web');
        await mkdir(webDir, { recursive: true });
        await writeFile(join(webDir, 'index.html'), '<html><head></head><body></body></html>');
        return { webDir, statusBar: { style: 'dark-content', background: '#ffffff' } };
      },
    });
    const r = await cli(['build'], [expo.adapter, flutter.adapter]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Building the web app with Flutter');
    expect(linked).toBe(false);
    const file = await built();
    expect(file.manifest).toMatchObject({
      framework: 'flutter',
      shims: { image_picker: { shim: 'camera' } },
    });
    expect([...file.files.keys()]).toEqual(['app/index.html']);
  });

  it('4: the Flutter toolchain message from the adapter', async () => {
    const r = await cli(
      ['build'],
      fakeAdapter({
        detectProject: async () => 'flutter',
        checkToolchain: async () => ({ ok: false, message: 'Flutter SDK not found.' }),
      }).adapter,
    );
    expect(r.code).toBe(4);
    expect(r.err).toContain('Flutter SDK not found.');
  });
});

describe('tapframe build: exit codes', () => {
  it('3: no Expo, React Native or Flutter project', async () => {
    const r = await cli(['build'], fakeAdapter({ detectProject: async () => false }).adapter);
    expect(r.code).toBe(3);
    expect(r.err).toContain('No Expo, React Native or Flutter project found');
    expect(r.err).toContain('pubspec.yaml depends on flutter');
  });

  it("3: bare React Native without expo (the adapter's message)", async () => {
    const r = await cli(
      ['build'],
      fakeAdapter({
        detectProject: async () => 'react-native',
        assertExpoInstalled: () => {
          throw new CoreError(
            'unsupported-project',
            "This React Native project doesn't have the 'expo' package",
          );
        },
      }).adapter,
    );
    expect(r.code).toBe(3);
    expect(r.err).toContain("doesn't have the 'expo' package");
  });

  it('3: a blocking dependency stops the build before any workspace is made', async () => {
    const r = await cli(
      ['build'],
      fakeAdapter({
        scan: async () => [
          {
            name: 'react-native-ble',
            status: 'blocking',
            note: 'It has native android/ios code and no shim.',
          },
        ],
      }).adapter,
    );
    expect(r.code).toBe(3);
    expect(r.err).toContain('react-native-ble: It has native android/ios code');
    expect(await workspaces()).toEqual([]);
  });

  it('4: toolchain missing, with the adapter message', async () => {
    const r = await cli(
      ['build'],
      fakeAdapter({
        checkToolchain: async () => ({
          ok: false,
          message: 'Expo needs Node ^22.13.0; you have 20.11.0.',
        }),
      }).adapter,
    );
    expect(r.code).toBe(4);
    expect(r.err).toContain('Expo needs Node ^22.13.0');
  });

  it('5: the framework build fails; the workspace is still removed', async () => {
    const r = await cli(
      ['build'],
      fakeAdapter({
        build: async () => {
          throw new CoreError(
            'framework-build-failed',
            'expo export failed (exit code 1). Its last lines:',
            'Fix it.',
            ['Error: boom'],
          );
        },
      }).adapter,
    );
    expect(r.code).toBe(5);
    expect(r.err).toContain('Error: boom');
    expect(await workspaces()).toEqual([]);
    await expect(readdir(join(dir, 'dist'))).rejects.toThrow();
  });

  it('2: a HAR that isn’t JSON (invalid-seed)', async () => {
    await write('demo/network.har', 'not json');
    await write('tapframe.config.json', { seed: { network: 'demo/network.har' } });
    const r = await cli(['build']);
    expect(r.code).toBe(2);
    expect(r.err).toContain("isn't valid JSON");
    expect(await workspaces()).toEqual([]);
  });

  it('2: seed paths outside the project, missing seed files, bad poster type, bad id, bad device', async () => {
    const cases: [object, string, Partial<BuildAdapter>?][] = [
      [
        { seed: { storage: '../secrets.json' } },
        'seed.storage: "../secrets.json" must be a path inside the project',
      ],
      [{ seed: { network: 'missing.har' } }, 'seed.network: "missing.har" wasn\'t found'],
      [{ seed: { files: 'nope' } }, 'seed.files: "nope" isn\'t a folder'],
      [{ poster: 'poster.gif' }, "isn't a WebP, PNG or JPEG"],
      [{ device: 'nokia-3310' }, "device: 'nokia-3310' isn't a device preset"],
      [{ id: 'bad id!' }, 'The app id "bad id!"'],
    ];
    for (const [config, message] of cases) {
      await write('tapframe.config.json', config);
      const r = await cli(['build']);
      expect(r.code, message).toBe(2);
      expect(r.err).toContain(message);
    }
    expect(await workspaces()).toEqual([]);
  });

  it('2: bad flags', async () => {
    expect((await cli(['build', '--device', 'x'])).code).toBe(2);
    expect((await cli(['build', '--look', 'windows'])).code).toBe(2);
    expect((await cli(['build', '--out'])).code).toBe(2);
    expect((await cli(['build', 'extra'])).code).toBe(2);
  });

  it('--help lists the build flags', async () => {
    const r = await cli(['build', '--help']);
    expect(r.code).toBe(0);
    for (const flag of ['--out', '--device', '--look', '--zip-ext', '--keep-temp', '--verbose'])
      expect(r.out).toContain(flag);
  });
});

describe('build helpers', () => {
  it('newBuildId: a 26-char Crockford ULID that sorts by time', () => {
    const a = newBuildId(1_700_000_000_000, new Uint8Array(10));
    const b = newBuildId(1_700_000_000_001, new Uint8Array(10).fill(255));
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a).toBe('01HF7YAT00' + '0'.repeat(16));
    expect(b.endsWith('Z'.repeat(16))).toBe(true);
    expect(a < b).toBe(true);
    expect(newBuildId()).not.toBe(newBuildId());
  });

  it('outputFileName keeps names file-system safe', () => {
    expect(outputFileName('com.x', '1.0.0', '01HF7YAT00ABCDEFGHJKMNPQRS')).toBe(
      'com.x-1.0.0-jkmnpqrs.tapframe',
    );
    expect(outputFileName('a/b', '1 beta', 'X'.repeat(26), true)).toBe(
      'a-b-1-beta-xxxxxxxx.tapframe.zip',
    );
    expect(outputFileName('..', '', 'X'.repeat(26))).toBe('app-app-xxxxxxxx.tapframe');
  });

  it('projectPath refuses absolute paths and paths that leave the project', () => {
    expect(projectPath(dir, 'demo/a.json', 'seed.storage')).toBe(join(dir, 'demo', 'a.json'));
    for (const bad of ['../a', '/etc/passwd', 'demo/../../a', '.', join(dir, 'a')])
      expect(() => projectPath(dir, bad, 'seed.storage')).toThrow(/inside the project/);
  });

  it("SHIMS_DIR is the CLI's assets/rn-shims folder", () => {
    expect(SHIMS_DIR.replace(/[\\/]+$/, '')).toMatch(/packages[\\/]cli[\\/]assets[\\/]rn-shims$/);
  });
});
