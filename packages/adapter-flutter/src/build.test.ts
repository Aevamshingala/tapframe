import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse, parseDocument } from 'yaml';
import {
  absolutizeOutsidePaths,
  addRobotoFont,
  addShimOverrides,
  build,
  buildWebArgs,
  copyShims,
  createFlutterAdapter,
  declaresRoboto,
  missingFlagsError,
  needsRoboto,
  OWN_OVERRIDE_NOTE,
  parseHelpFlags,
  removeServiceWorker,
  scan,
  shimFloors,
  stripServiceWorkerSettings,
  WASM_FLAG,
  type Runner,
} from './index.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const FONTS_DIR = fileURLToPath(new URL('../assets/fonts/', import.meta.url));
const HELP_3_22 = await readFile(join(FIXTURES, 'build-web-help-3.22.3.txt'), 'utf8');
const HELP_3_50 = await readFile(join(FIXTURES, 'build-web-help-3.50.1.txt'), 'utf8');

const failsafe = (text: string) => parseDocument(text, { schema: 'failsafe' });

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tapframe-flutter-build-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const write = async (path: string, content: string | object = '') => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
};

describe('step 2: dependency_overrides', () => {
  it('adds a path override per shim, relative to the workspace', () => {
    const doc = failsafe('name: app\ndependencies:\n  image_picker: ^1.1.2\n');
    expect(addShimOverrides(doc, ['image_picker', 'shared_preferences'])).toEqual([
      'image_picker',
      'shared_preferences',
    ]);
    expect(parse(doc.toString())).toMatchObject({
      dependency_overrides: {
        image_picker: { path: '.tapframe/shims/image_picker' },
        shared_preferences: { path: '.tapframe/shims/shared_preferences' },
      },
    });
  });

  it('merges with existing overrides; an existing override of the same package wins', () => {
    const doc = failsafe(
      'name: app # the app\ndependency_overrides:\n  intl: 0.19.0\n  image_picker:\n    path: ../my_picker\n',
    );
    expect(addShimOverrides(doc, ['image_picker', 'share_plus'])).toEqual(['share_plus']);
    const text = doc.toString();
    expect(text).toContain('# the app');
    expect(parse(text).dependency_overrides).toEqual({
      intl: '0.19.0',
      image_picker: { path: '../my_picker' },
      share_plus: { path: '.tapframe/shims/share_plus' },
    });
  });

  it('fills an empty dependency_overrides: section, and leaves the file alone with no shims', () => {
    const doc = failsafe('name: app\ndependency_overrides:\n');
    expect(addShimOverrides(doc, [])).toEqual([]);
    expect(doc.toString()).toBe('name: app\ndependency_overrides:\n');
    addShimOverrides(doc, ['vibration']);
    expect(parse(doc.toString()).dependency_overrides).toEqual({
      vibration: { path: '.tapframe/shims/vibration' },
    });
  });

  it('dependency_overrides that is not a map → unsupported-project', () => {
    expect(() => addShimOverrides(failsafe('dependency_overrides: [a]\n'), ['vibration'])).toThrow(
      expect.objectContaining({ code: 'unsupported-project' }) as Error,
    );
  });

  it('scan: a registry plugin the app overrides itself is not shimmed, with a note', async () => {
    const project = join(root, 'app');
    const pkg = join(root, 'my_picker');
    await write(
      join(project, 'pubspec.yaml'),
      'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n  image_picker: ^1.1.2\ndependency_overrides:\n  image_picker:\n    path: ../my_picker\n',
    );
    await write(join(pkg, 'pubspec.yaml'), 'name: image_picker\nversion: 1.1.2\n');
    await write(join(project, '.dart_tool', 'package_config.json'), {
      configVersion: 2,
      packages: [{ name: 'image_picker', rootUri: pathToFileURL(pkg).href }],
    });
    expect((await scan(project)).find((r) => r.name === 'image_picker')).toEqual({
      name: 'image_picker',
      status: 'web',
      note: OWN_OVERRIDE_NOTE,
    });
    // pubspec_overrides.yaml counts too.
    await write(
      join(project, 'pubspec.yaml'),
      'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n  image_picker: ^1.1.2\n',
    );
    await write(
      join(project, 'pubspec_overrides.yaml'),
      'dependency_overrides:\n  image_picker:\n    path: ../my_picker\n',
    );
    expect((await scan(project)).find((r) => r.name === 'image_picker')?.status).toBe('web');
  });
});

describe('path dependencies outside the project', () => {
  it('become absolute; paths inside the project and other entries stay as they are', () => {
    const project = resolve(root, 'app');
    const doc = failsafe(
      'dependencies:\n  shared:\n    path: ../shared\n  inner:\n    path: packages/inner\n  intl: 1.10\ndev_dependencies:\n  lints:\n    path: ../../lints\n',
    );
    expect(absolutizeOutsidePaths(doc, project)).toBe(true);
    const text = doc.toString();
    expect(text).toContain('intl: 1.10'); // failsafe: 1.10 is not rewritten as 1.1
    expect(parse(text)).toMatchObject({
      dependencies: {
        shared: { path: resolve(root, 'shared') },
        inner: { path: 'packages/inner' },
      },
      dev_dependencies: { lints: { path: resolve(root, '../lints') } },
    });
    expect(absolutizeOutsidePaths(failsafe('dependencies:\n  a: ^1.0.0\n'), project)).toBe(false);
  });
});

describe('step 3: Roboto fallback', () => {
  it('only below Flutter 3.47', () => {
    expect(needsRoboto('3.22.3')).toBe(true);
    expect(needsRoboto('3.46.9')).toBe(true);
    expect(needsRoboto('3.47.0-0.1.pre')).toBe(true);
    expect(needsRoboto('3.47.0')).toBe(false);
    expect(needsRoboto('3.50.1')).toBe(false);
  });

  it('declares the family, merged into an existing fonts list', () => {
    const doc = failsafe(
      'flutter:\n  uses-material-design: true\n  fonts:\n    - family: Inter\n      fonts:\n        - asset: fonts/Inter.ttf\n',
    );
    expect(declaresRoboto(doc)).toBe(false);
    addRobotoFont(doc);
    expect(declaresRoboto(doc)).toBe(true);
    expect(parse(doc.toString()).flutter).toEqual({
      'uses-material-design': true,
      fonts: [
        { family: 'Inter', fonts: [{ asset: 'fonts/Inter.ttf' }] },
        { family: 'Roboto', fonts: [{ asset: 'tapframe_fonts/Roboto-Regular.ttf' }] },
      ],
    });
  });

  it('creates flutter.fonts when the app has no flutter section or an empty one', () => {
    for (const text of ['name: app\n', 'name: app\nflutter:\n']) {
      const doc = failsafe(text);
      addRobotoFont(doc);
      expect(parse(doc.toString()).flutter).toEqual({
        fonts: [{ family: 'Roboto', fonts: [{ asset: 'tapframe_fonts/Roboto-Regular.ttf' }] }],
      });
    }
  });

  it('an app that declares Roboto itself is recognised', () => {
    const doc = failsafe(
      'flutter:\n  fonts:\n    - family: Roboto\n      fonts:\n        - asset: a.ttf\n',
    );
    expect(declaresRoboto(doc)).toBe(true);
  });
});

describe('step 5: flags', () => {
  it('reads the flags each real SDK lists, including --[no-] pairs', () => {
    const f22 = parseHelpFlags(HELP_3_22);
    const f50 = parseHelpFlags(HELP_3_50);
    for (const f of [f22, f50]) {
      for (const flag of [
        '--release',
        '--base-href',
        '--dart-define',
        '--no-web-resources-cdn',
        '--wasm',
      ]) {
        expect(f.has(flag)).toBe(true);
      }
    }
    expect(f22.has('--no-wasm-dry-run')).toBe(false);
    expect(f50.has('--no-wasm-dry-run')).toBe(true);
    expect(f22.has('--web-renderer')).toBe(true);
    expect(f50.has('--web-renderer')).toBe(false);
  });

  it('3.22.3: the spec flags, no --no-wasm-dry-run, never --web-renderer', () => {
    const { args, missing } = buildWebArgs(parseHelpFlags(HELP_3_22), false);
    expect(args).toEqual([
      'build',
      'web',
      '--release',
      '--base-href',
      '/app/',
      '--dart-define=TAPFRAME=true',
      '--no-web-resources-cdn',
    ]);
    expect(missing).toEqual([]);
  });

  it('3.50.1: adds --no-wasm-dry-run; --wasm only when config flutter.wasm is true', () => {
    const flags = parseHelpFlags(HELP_3_50);
    expect(buildWebArgs(flags, false).args.slice(-1)).toEqual(['--no-wasm-dry-run']);
    expect(buildWebArgs(flags, true).args).toContain('--wasm');
    expect(buildWebArgs(flags, false).args).not.toContain('--wasm');
    expect(buildWebArgs(flags, true).args.join(' ')).not.toContain('--web-renderer');
  });

  it('an essential flag the version lacks is reported as missing, with why it is needed', () => {
    const flags = parseHelpFlags(HELP_3_22.replace('--[no-]web-resources-cdn', ''));
    const { missing } = buildWebArgs(flags, false);
    expect(missing.map((f) => f.args[0])).toEqual(['--no-web-resources-cdn']);
    const error = missingFlagsError('3.22.3', missing);
    expect(error).toMatchObject({
      code: 'toolchain-missing',
      fix: 'Use a Flutter version that has it (3.22 and newer were tested), then build again.',
    });
    expect(error.details[0]).toMatch(/^--no-web-resources-cdn: without it the app downloads/);
    expect(
      buildWebArgs(new Set(['--release']), false).missing.map((f) => f.args[0]!.split('=')[0]),
    ).toEqual(['--base-href', '--dart-define', '--no-web-resources-cdn']);
  });

  it('--wasm is essential only when configured; its fix offers flutter.wasm: false', () => {
    const flags = parseHelpFlags(HELP_3_50);
    flags.delete('--wasm');
    expect(buildWebArgs(flags, false).missing).toEqual([]);
    const { missing } = buildWebArgs(flags, true);
    expect(missing).toEqual([WASM_FLAG]);
    expect(missingFlagsError('3.50.1', missing).fix).toContain('set flutter.wasm to false');
  });

  it('no flag list → the essential flags as they are, no optional ones', () => {
    const { args, missing } = buildWebArgs(null, false);
    expect(args).toContain('--no-web-resources-cdn');
    expect(args).not.toContain('--no-wasm-dry-run');
    expect(missing).toEqual([]);
  });
});

// The end of flutter_bootstrap.js as each SDK writes it (Spike 2 builds), after flutter.js's code.
const LOADER = 'var g=class{async load({serviceWorkerSettings:e,onEntrypointLoaded:n,nonce:r}){}};';
const BOOT_3_22 = `${LOADER}\n_flutter.loader.load({\n  serviceWorkerSettings: {\n    serviceWorkerVersion: "2164392485"\n  }\n});\n`;
const BOOT_3_50 = `${LOADER}\n_flutter.loader.load({\n  serviceWorkerSettings: {\n    serviceWorkerVersion: "2536117132" /* Flutter's service worker is deprecated and will be removed in a future Flutter release. */\n  }\n});\n`;
const INDEX =
  '<!DOCTYPE html><html><head><base href="/app/"></head><body><script src="flutter_bootstrap.js" async></script></body></html>';

describe('step 6: service worker', () => {
  it("removes serviceWorkerSettings from both SDKs' loader call, not from flutter.js", () => {
    for (const boot of [BOOT_3_22, BOOT_3_50]) {
      const out = stripServiceWorkerSettings(boot);
      expect(out).toContain(LOADER);
      expect(out).toMatch(/_flutter\.loader\.load\(\{\s*\}\);/);
      expect(out).not.toContain('serviceWorkerVersion');
    }
  });

  it('deletes flutter_service_worker.js and rewrites flutter_bootstrap.js; no warning', async () => {
    await write(join(root, 'index.html'), INDEX);
    await write(join(root, 'flutter_bootstrap.js'), BOOT_3_22);
    await write(
      join(root, 'flutter_service_worker.js'),
      'self.addEventListener("fetch", () => {});',
    );
    expect(await removeServiceWorker(root)).toBeNull();
    expect(await readdir(root)).not.toContain('flutter_service_worker.js');
    expect(await readFile(join(root, 'flutter_bootstrap.js'), 'utf8')).not.toContain(
      'serviceWorkerVersion',
    );
    expect(await readFile(join(root, 'index.html'), 'utf8')).toBe(INDEX);
  });

  it('the loader inline in a custom index.html is handled too', async () => {
    await write(join(root, 'index.html'), `<script>${BOOT_3_50}</script>`);
    expect(await removeServiceWorker(root)).toBeNull();
    expect(await readFile(join(root, 'index.html'), 'utf8')).not.toContain('serviceWorkerVersion');
  });

  it('warns when the registration cannot be found or removed', async () => {
    // No loader call at all (a custom index.html loading main.dart.js itself).
    await write(join(root, 'index.html'), '<script src="main.dart.js"></script>');
    expect(await removeServiceWorker(root)).toContain('service worker');
    // The pre-3.22 call.
    await write(
      join(root, 'index.html'),
      '<script>_flutter.loader.loadEntrypoint({ serviceWorker: { serviceWorkerVersion: v } });</script>',
    );
    expect(await removeServiceWorker(root)).toContain('service worker');
    // Settings passed as a variable.
    await write(join(root, 'index.html'), INDEX);
    await write(
      join(root, 'flutter_bootstrap.js'),
      `${LOADER}\nconst s = { serviceWorkerVersion: "1" };\n_flutter.loader.load({ serviceWorkerSettings: s });\n`,
    );
    expect(await removeServiceWorker(root)).toContain('service worker');
  });
});

describe('build (fake flutter)', () => {
  type Call = { args: readonly string[]; cwd: string; pubspec?: unknown };

  /** A project + workspace + CLI folders, and a fake flutter that writes a 3.22-style build/web. */
  async function setup(opts: { version?: string; help?: string; pubspec?: string } = {}) {
    const projectDir = join(root, 'app');
    const workDir = join(projectDir, '.tapframe', 'build-test');
    const shimsDir = join(root, 'dart-shims');
    const cache = join(root, 'cache');
    const text =
      opts.pubspec ??
      'name: demo_app\nversion: 1.0.0\ndependencies:\n  flutter:\n    sdk: flutter\n  image_picker: ^1.1.2\n  shared:\n    path: ../shared\n';
    for (const dir of [projectDir, workDir]) await write(join(dir, 'pubspec.yaml'), text);
    await write(
      join(cache, 'image_picker', 'pubspec.yaml'),
      'name: image_picker\nversion: 1.1.2\n',
    );
    await write(join(root, 'shared', 'pubspec.yaml'), 'name: shared\nversion: 0.1.0\n');
    await write(join(projectDir, '.dart_tool', 'package_config.json'), {
      configVersion: 2,
      packages: [
        { name: 'image_picker', rootUri: pathToFileURL(join(cache, 'image_picker')).href },
        { name: 'shared', rootUri: '../../shared' },
      ],
    });
    await write(
      join(projectDir, 'pubspec.lock'),
      'packages:\n  image_picker:\n    version: "1.1.2"\n  shared:\n    version: "0.1.0"\n',
    );
    await write(join(shimsDir, 'image_picker', 'v1', 'pubspec.yaml'), 'name: image_picker\n');
    await write(join(shimsDir, 'image_picker', 'v1', 'lib', 'image_picker.dart'), '// shim\n');

    const version = opts.version ?? '3.22.3';
    const calls: Call[] = [];
    const run = vi.fn<Runner>(async (command, args, cwd) => {
      const call: Call = { args, cwd };
      calls.push(call);
      if (args[0] === '--version') {
        return { exitCode: 0, stdout: JSON.stringify({ frameworkVersion: version }), stderr: '' };
      }
      if (args[0] === 'pub') {
        call.pubspec = parse(await readFile(join(cwd, 'pubspec.yaml'), 'utf8'));
        return { exitCode: 0, stdout: 'Got dependencies!', stderr: '' };
      }
      if (args.includes('-h')) return { exitCode: 0, stdout: opts.help ?? HELP_3_22, stderr: '' };
      const web = join(cwd, 'build', 'web');
      await write(join(web, 'index.html'), INDEX);
      await write(join(web, 'flutter_bootstrap.js'), BOOT_3_22);
      await write(join(web, 'flutter_service_worker.js'), '');
      return { exitCode: 0, stdout: '√ Built build\\web', stderr: '' };
    });
    const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
    const ctx = {
      projectDir,
      workDir,
      config: { flutter: { wasm: false } } as never,
      buildId: 'test',
      log,
    };
    return { projectDir, workDir, shimsDir, run, calls, log, ctx };
  }

  it('3.22.3: shim copied, override + Roboto added, pub get, spec flags, worker removed', async () => {
    const { projectDir, workDir, shimsDir, run, calls, log, ctx } = await setup();
    const projectPubspec = await readFile(join(projectDir, 'pubspec.yaml'), 'utf8');
    const out = await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run });

    expect(out).toEqual({
      webDir: join(workDir, 'build', 'web'),
      statusBar: { style: 'dark-content', background: '#ffffff' },
    });
    expect(
      await readFile(join(workDir, '.tapframe/shims/image_picker/lib/image_picker.dart'), 'utf8'),
    ).toBe('// shim\n');
    const pub = calls.find((c) => c.args[0] === 'pub')!;
    expect(resolve(pub.cwd)).toBe(resolve(workDir));
    expect(pub.pubspec).toMatchObject({
      dependencies: { shared: { path: resolve(root, 'shared') } },
      dependency_overrides: { image_picker: { path: '.tapframe/shims/image_picker' } },
      flutter: {
        fonts: [{ family: 'Roboto', fonts: [{ asset: 'tapframe_fonts/Roboto-Regular.ttf' }] }],
      },
    });
    expect(
      (await readFile(join(workDir, 'tapframe_fonts', 'Roboto-Regular.ttf'))).byteLength,
    ).toBeGreaterThan(100_000);
    const buildCall = calls.at(-1)!;
    expect(buildCall.args).toEqual([
      'build',
      'web',
      '--release',
      '--base-href',
      '/app/',
      '--dart-define=TAPFRAME=true',
      '--no-web-resources-cdn',
    ]);
    expect(run.mock.calls.at(-1)![3]).toMatchObject({ timeoutMs: 20 * 60_000 });
    const web = join(workDir, 'build', 'web');
    expect(await readdir(web)).not.toContain('flutter_service_worker.js');
    expect(await readFile(join(web, 'flutter_bootstrap.js'), 'utf8')).not.toContain(
      'serviceWorkerVersion',
    );
    expect((await readdir(join(web, 'assets', 'tapframe_fonts'))).sort()).toEqual([
      'LICENSE.txt',
      'NOTICE.md',
    ]);
    expect(log.warn).not.toHaveBeenCalled();
    // The real project is untouched.
    expect(await readFile(join(projectDir, 'pubspec.yaml'), 'utf8')).toBe(projectPubspec);
  });

  it('3.50.1: no Roboto (Flutter bundles it), --no-wasm-dry-run added', async () => {
    const { workDir, shimsDir, run, calls, ctx } = await setup({
      version: '3.50.1',
      help: HELP_3_50,
    });
    await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run });
    expect(
      (calls.find((c) => c.args[0] === 'pub')!.pubspec as { flutter?: unknown }).flutter,
    ).toBeUndefined();
    expect(await readdir(workDir)).not.toContain('tapframe_fonts');
    expect(calls.at(-1)!.args.at(-1)).toBe('--no-wasm-dry-run');
  });

  it('Roboto is not added when the app declares its own Roboto family', async () => {
    const pubspec =
      'name: demo_app\ndependencies:\n  flutter:\n    sdk: flutter\nflutter:\n  fonts:\n    - family: Roboto\n      fonts:\n        - asset: fonts/MyRoboto.ttf\n';
    const { workDir, shimsDir, run, ctx } = await setup({ pubspec });
    await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run });
    expect(await readdir(workDir)).not.toContain('tapframe_fonts');
    expect(await readFile(join(workDir, 'pubspec.yaml'), 'utf8')).toBe(pubspec);
  });

  it('a missing essential flag stops the build (exit 4) before pub get or the build run', async () => {
    const help = HELP_3_22.replace('--[no-]web-resources-cdn', '');
    const { workDir, shimsDir, run, calls, ctx } = await setup({ help });
    const pubspecBefore = await readFile(join(workDir, 'pubspec.yaml'), 'utf8');
    await expect(build(ctx, { shimsDir, fontsDir: FONTS_DIR, run })).rejects.toMatchObject({
      code: 'toolchain-missing',
      message:
        "Flutter 3.22.3's flutter build web has no --no-web-resources-cdn option, which tapframe needs, so the build stopped.",
    });
    expect(calls.map((c) => c.args.join(' '))).toEqual(['--version --machine', 'build web -h']);
    expect(await readFile(join(workDir, 'pubspec.yaml'), 'utf8')).toBe(pubspecBefore);
  });

  it('a version without the optional --no-wasm-dry-run builds without it and no warning', async () => {
    const { shimsDir, run, calls, log, ctx } = await setup({ version: '3.22.3', help: HELP_3_22 });
    await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run });
    expect(calls.at(-1)!.args).not.toContain('--no-wasm-dry-run');
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('pubspec_overrides.yaml with its own section gets the overrides (pub reads that one)', async () => {
    const { workDir, shimsDir, run, ctx } = await setup();
    await write(join(workDir, 'pubspec_overrides.yaml'), 'dependency_overrides:\n  intl: 0.19.0\n');
    await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run });
    expect(parse(await readFile(join(workDir, 'pubspec_overrides.yaml'), 'utf8'))).toEqual({
      dependency_overrides: {
        intl: '0.19.0',
        image_picker: { path: '.tapframe/shims/image_picker' },
      },
    });
    expect(
      parse(await readFile(join(workDir, 'pubspec.yaml'), 'utf8')).dependency_overrides,
    ).toBeUndefined();
  });

  it('a shimmed plugin without a Dart shim folder stops the build (exit 3) before pub get or the build run', async () => {
    const { shimsDir, run, calls, ctx } = await setup();
    await rm(join(shimsDir, 'image_picker'), { recursive: true });
    await expect(build(ctx, { shimsDir, fontsDir: FONTS_DIR, run })).rejects.toMatchObject({
      code: 'unsupported-project',
      details: ['image_picker 1.x: no Dart shim in this tapframe install'],
    });
    expect(calls.map((c) => c.args.join(' '))).toEqual(['--version --machine', 'build web -h']);
  });

  it('a shim needing a newer Flutter or Dart stops the build (exit 4) before anything is copied', async () => {
    const { workDir, shimsDir, run, calls, ctx } = await setup({ version: '3.22.3' });
    await write(
      join(shimsDir, 'image_picker', 'v1', 'pubspec.yaml'),
      'name: image_picker\nenvironment:\n  sdk: ^3.11.0\n  flutter: ">=3.41.0"\n',
    );
    const error = await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run }).catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: 'toolchain-missing',
      message: 'A Dart shim needs a newer Flutter than 3.22.3.',
      fix: 'Build the demo with Flutter 3.41.0 or newer (flutter upgrade), then build again.',
      details: ['image_picker 1.x: the shim needs Flutter 3.41.0 (Dart 3.11.0) or newer'],
    });
    expect(await readdir(workDir)).not.toContain('.tapframe');
    expect(calls.map((c) => c.args.join(' '))).toEqual(['--version --machine', 'build web -h']);
  });

  it('shim floors: Flutter and Dart minimums from >= and ^ constraints', async () => {
    await write(
      join(root, 's', 'pubspec.yaml'),
      "environment:\n  sdk: '>=3.4.0 <4.0.0'\n  flutter: '>=3.22.0'\n",
    );
    expect(await shimFloors(join(root, 's'))).toEqual({ flutter: '3.22.0', dart: '3.4.0' });
    await write(join(root, 's', 'pubspec.yaml'), 'name: x\n');
    expect(await shimFloors(join(root, 's'))).toEqual({ flutter: undefined, dart: undefined });
    // A Dart floor alone (Flutter's is old): Dart decides, when the version reports it.
    const modules = [{ name: 'geolocator', status: 'shimmed' as const, version: '14.1.2' }];
    await write(
      join(root, 'shims', 'geolocator', 'v14', 'pubspec.yaml'),
      'environment:\n  sdk: ^3.5.0\n  flutter: ">=2.8.0"\n',
    );
    await expect(
      copyShims(modules, join(root, 'shims'), join(root, 'w'), {
        flutter: '3.22.3',
        dart: '3.4.4',
      }),
    ).rejects.toMatchObject({
      code: 'toolchain-missing',
      // The hint names the Flutter that ships Dart 3.5 (registry), not the pubspec's 2.8.
      fix: 'Build the demo with Flutter 3.24.0 or newer (flutter upgrade), then build again.',
      details: ['geolocator 14.x: the shim needs Flutter 3.24.0 (Dart 3.5.0) or newer'],
    });
    expect(
      await copyShims(modules, join(root, 'shims'), join(root, 'w'), {
        flutter: '3.24.0',
        dart: '3.5.0',
      }),
    ).toEqual(['geolocator']);
  });

  it('flutter build web failing → framework-build-failed with its last lines', async () => {
    const { shimsDir, run, ctx } = await setup();
    const failing: Runner = async (command, args, cwd, opts) =>
      args[0] === 'build' && !args.includes('-h')
        ? { exitCode: 1, stdout: '', stderr: "lib/main.dart:3:1: Error: Expected ';'" }
        : run(command, args, cwd, opts);
    const error = await build(ctx, { shimsDir, fontsDir: FONTS_DIR, run: failing }).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: 'framework-build-failed' });
    expect((error as { details: string[] }).details.join('\n')).toContain("Expected ';'");
  });

  it('createFlutterAdapter is a full adapter with id flutter', () => {
    const adapter = createFlutterAdapter({ shimsDir: root, fontsDir: FONTS_DIR });
    expect(adapter.id).toBe('flutter');
    expect(typeof adapter.build).toBe('function');
  });
});
