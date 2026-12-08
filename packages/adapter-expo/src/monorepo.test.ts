// M3.3: workspace detection, Node-style package lookup and the Metro additions, on temp folders.
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkToolchain,
  findInstalledPackage,
  findWorkspace,
  matchesWorkspace,
  monorepoPaths,
  notInstalledNote,
  packageJsonPatterns,
  pnpmWorkspacePatterns,
  resolutionDirs,
  scan,
  WEB_PACKAGES_FIX,
  workspaceMembers,
  writeMetroOverride,
  writeShimMap,
  type Runner,
  type Workspace,
} from './index.js';

const requireFresh = createRequire(import.meta.url);

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-expo-mono-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const p = (...parts: string[]) => join(dir, ...parts);
const write = async (path: string, content: string | object = '') => {
  await mkdir(dirname(p(path)), { recursive: true });
  await writeFile(p(path), typeof content === 'string' ? content : JSON.stringify(content));
};
/** `<at>/node_modules/<name>/package.json` plus the given files. */
const installed = async (at: string, name: string, files: Record<string, string> = {}) => {
  await write(join(at, 'node_modules', name, 'package.json'), { name, version: '1.0.0' });
  for (const [path, content] of Object.entries(files))
    await write(join(at, 'node_modules', name, path), content);
};
/** A directory link: a junction on Windows (as npm and pnpm make them), a symlink elsewhere. */
const link = async (target: string, path: string) => {
  await mkdir(dirname(p(path)), { recursive: true });
  await symlink(p(target), p(path), process.platform === 'win32' ? 'junction' : 'dir');
};
/** An npm workspace at `dir` with an Expo app in apps/demo. */
const npmWorkspace = async (dependencies: Record<string, string> = {}) => {
  await write('package.json', {
    name: 'root',
    private: true,
    workspaces: ['apps/*', 'packages/*'],
  });
  await write('package-lock.json', '{}');
  await write('apps/demo/package.json', { name: 'demo', dependencies });
};

describe('workspace manifests', () => {
  it('pnpm-workspace.yaml: block and flow lists, quotes and comments; null without `packages`', () => {
    expect(
      pnpmWorkspacePatterns(
        [
          '# workspace',
          'packages:',
          "  - 'apps/*'",
          '  - "packages/**" # libraries',
          '',
          '  - tools/cli',
          "  - '!**/test/**'",
          'onlyBuiltDependencies:',
          '  - esbuild',
        ].join('\r\n'),
      ),
    ).toEqual(['apps/*', 'packages/**', 'tools/cli', '!**/test/**']);
    expect(pnpmWorkspacePatterns('packages: [\'apps/*\', "libs/*"]\n')).toEqual([
      'apps/*',
      'libs/*',
    ]);
    // pnpm 10 settings-only file in a single-package project.
    expect(pnpmWorkspacePatterns('onlyBuiltDependencies:\n  - esbuild\n')).toBeNull();
  });

  it('package.json `workspaces`: an array or yarn classic `{ packages }`; otherwise null', () => {
    expect(packageJsonPatterns({ workspaces: ['apps/*', 1, ''] })).toEqual(['apps/*']);
    expect(packageJsonPatterns({ workspaces: { packages: ['libs/*'], nohoist: ['x'] } })).toEqual([
      'libs/*',
    ]);
    expect(packageJsonPatterns({ name: 'app' })).toBeNull();
    expect(packageJsonPatterns({ workspaces: 'apps/*' })).toBeNull();
    expect(packageJsonPatterns(null)).toBeNull();
  });

  it('matchesWorkspace: *, ?, ** and ! patterns; wildcards never match dot folders', () => {
    const patterns = ['apps/*', './libs/**/', 'tools/cli', 'v?/pkg', '!libs/**/fixtures'];
    expect(matchesWorkspace('apps/demo', patterns)).toBe(true);
    expect(matchesWorkspace('apps/demo/nested', patterns)).toBe(false);
    expect(matchesWorkspace('apps/.tapframe', patterns)).toBe(false);
    expect(matchesWorkspace('libs/ui', patterns)).toBe(true);
    expect(matchesWorkspace('libs/a/b/c', patterns)).toBe(true);
    expect(matchesWorkspace('libs/a/.tapframe/build-x', patterns)).toBe(false);
    expect(matchesWorkspace('libs/a/fixtures', patterns)).toBe(false);
    expect(matchesWorkspace('tools/cli', patterns)).toBe(true);
    expect(matchesWorkspace('tools/other', patterns)).toBe(false);
    expect(matchesWorkspace('v2/pkg', patterns)).toBe(true);
    expect(matchesWorkspace('v10/pkg', patterns)).toBe(false);
    expect(matchesWorkspace('apps/demo', ['apps/demo/package.json'])).toBe(true);
    // Regex characters in names are literals.
    expect(matchesWorkspace('appsXdemo', ['apps.demo'])).toBe(false);
  });
});

describe('findWorkspace', () => {
  it('npm or yarn workspaces: the root that lists the app; the manager comes from the lockfile', async () => {
    await npmWorkspace();
    expect(await findWorkspace(p('apps/demo'))).toEqual({
      root: dir,
      manager: 'npm',
      patterns: ['apps/*', 'packages/*'],
    });
    await rm(p('package-lock.json'));
    await write('yarn.lock', '');
    expect((await findWorkspace(p('apps/demo')))?.manager).toBe('yarn');
    await rm(p('yarn.lock'));
    await write('bun.lock', '');
    expect((await findWorkspace(p('apps/demo')))?.manager).toBe('bun');
  });

  it('pnpm-workspace.yaml wins over package.json; settings-only yaml falls back to package.json', async () => {
    await npmWorkspace();
    await write('pnpm-workspace.yaml', "packages:\n  - 'apps/**'\n");
    expect(await findWorkspace(p('apps/demo'))).toEqual({
      root: dir,
      manager: 'pnpm',
      patterns: ['apps/**'],
    });
    await write('pnpm-workspace.yaml', 'onlyBuiltDependencies: [esbuild]\n');
    expect((await findWorkspace(p('apps/demo')))?.manager).toBe('npm');
  });

  it("skips a manifest that doesn't list the app (a parent repository's own workspace)", async () => {
    await write('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n");
    await write('fixtures/app/package.json', { name: 'app' });
    expect(await findWorkspace(p('fixtures/app'))).toBeNull();
    // A nested workspace that does list it is found first.
    await write('fixtures/package.json', { name: 'inner', workspaces: ['app'] });
    expect((await findWorkspace(p('fixtures/app')))?.root).toBe(p('fixtures'));
    // Excluded by a negation: not a member.
    await write('fixtures/package.json', { name: 'inner', workspaces: ['*', '!app'] });
    expect(await findWorkspace(p('fixtures/app'))).toBeNull();
  });

  it('an app that is itself the workspace root; an invalid parent package.json is ignored', async () => {
    await write('package.json', { name: 'app', workspaces: ['packages/*'] });
    expect((await findWorkspace(dir))?.root).toBe(dir);
    await write('apps/demo/package.json', { name: 'demo' });
    await write('package.json', '{ not json');
    expect(await findWorkspace(p('apps/demo'))).toBeNull();
  });

  it('resolutionDirs: the app and its parents up to the root; only the app without a workspace', async () => {
    const ws: Workspace = { root: dir, manager: 'npm', patterns: ['apps/*/*'] };
    expect(resolutionDirs(p('apps/group/demo'), ws)).toEqual([
      p('apps/group/demo'),
      p('apps/group'),
      p('apps'),
      dir,
    ]);
    expect(resolutionDirs(p('apps/demo'), null)).toEqual([p('apps/demo')]);
    expect(resolutionDirs(dir, ws)).toEqual([dir]);
  });
});

describe('findInstalledPackage: Node-style lookup up to the workspace root', () => {
  it('hoisted to the root (npm/yarn), nearest first, scoped names', async () => {
    await npmWorkspace();
    const ws = await findWorkspace(p('apps/demo'));
    await installed('.', 'expo-haptics');
    await installed('.', '@scope/pkg');
    expect(await findInstalledPackage(p('apps/demo'), 'expo-haptics', ws)).toBe(
      p('node_modules/expo-haptics'),
    );
    expect(await findInstalledPackage(p('apps/demo'), '@scope/pkg', ws)).toBe(
      p('node_modules/@scope/pkg'),
    );
    // A version the app installs itself (not hoisted) wins, as in Node.
    await installed('apps/demo', 'expo-haptics');
    expect(await findInstalledPackage(p('apps/demo'), 'expo-haptics', ws)).toBe(
      p('apps/demo/node_modules/expo-haptics'),
    );
    expect(await findInstalledPackage(p('apps/demo'), 'missing', ws)).toBeNull();
    // Without the workspace, only the app's own node_modules (the behaviour before M3.3).
    expect(await findInstalledPackage(p('apps/demo'), '@scope/pkg', null)).toBeNull();
  });

  it("pnpm's layout: links (junctions on Windows) into node_modules/.pnpm are followed", async () => {
    await write('pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n");
    await write('apps/demo/package.json', { name: 'demo' });
    const store = 'node_modules/.pnpm/expo-haptics@58.0.8/node_modules/expo-haptics';
    await write(`${store}/package.json`, { name: 'expo-haptics' });
    await link(store, 'apps/demo/node_modules/expo-haptics');
    const ws = await findWorkspace(p('apps/demo'));
    const found = await findInstalledPackage(p('apps/demo'), 'expo-haptics', ws);
    expect(found).toBe(p('apps/demo/node_modules/expo-haptics'));
    expect(JSON.parse(await readFile(join(found ?? '', 'package.json'), 'utf8'))).toEqual({
      name: 'expo-haptics',
    });
    // A dangling link isn't an installed package.
    await link('node_modules/.pnpm/gone', 'apps/demo/node_modules/gone');
    expect(await findInstalledPackage(p('apps/demo'), 'gone', ws)).toBeNull();
  });

  it('never above the workspace root', async () => {
    await write('repo/package.json', { name: 'root', workspaces: ['apps/*'] });
    await write('repo/apps/demo/package.json', { name: 'demo' });
    await installed('.', 'outside');
    const ws = await findWorkspace(p('repo/apps/demo'));
    expect(ws?.root).toBe(p('repo'));
    expect(await findInstalledPackage(p('repo/apps/demo'), 'outside', ws)).toBeNull();
  });
});

describe('scan and checkToolchain in a workspace (doctor)', () => {
  it('finds dependencies hoisted to the root and links to workspace packages', async () => {
    await npmWorkspace({
      'expo-haptics': '58.0.8',
      'pure-js': '1.0.0',
      native: '1.0.0',
      ui: '1.0.0',
    });
    await installed('.', 'pure-js', { 'index.js': '' });
    await installed('.', 'native', { 'android/build.gradle': '' });
    await write('packages/ui/package.json', { name: 'ui' });
    await write('packages/ui/index.js', '');
    await link('packages/ui', 'node_modules/ui');
    const reports = await scan(p('apps/demo'));
    expect(reports).toEqual([
      { name: 'expo-haptics', status: 'shimmed', shim: 'haptics' },
      { name: 'pure-js', status: 'web' },
      expect.objectContaining({ name: 'native', status: 'blocking' }),
      { name: 'ui', status: 'web' },
    ]);
    expect(reports[2]?.note).toContain('native android/ios code');
  });

  it('a dependency installed nowhere: install in the workspace root, with the manager', async () => {
    await npmWorkspace({ 'left-pad': '1.0.0' });
    const [r] = await scan(p('apps/demo'));
    expect(r).toEqual({
      name: 'left-pad',
      status: 'blocking',
      note: `Not installed in node_modules. Run npm install in the workspace root (${dir}), then run tapframe doctor again.`,
    });
    expect(notInstalledNote(null)).toBe(
      'Not installed in node_modules. Run npm install (or your package manager) in the project, then run tapframe doctor again.',
    );
  });

  it('checkToolchain resolves expo and the web packages from the root node_modules', async () => {
    await npmWorkspace();
    await write('node_modules/expo/package.json', {
      name: 'expo',
      engines: { node: '^22.13.0' },
    });
    for (const name of ['react-dom', 'react-native-web', '@expo/metro-runtime'])
      await installed('.', name);
    const ok: Runner = async () => ({ exitCode: 0, stdout: '58.0.0', stderr: '' });
    expect(await checkToolchain(p('apps/demo'), { nodeVersion: 'v22.14.0', run: ok })).toEqual({
      ok: true,
    });
    expect(
      (await checkToolchain(p('apps/demo'), { nodeVersion: 'v20.0.0', run: ok })).message,
    ).toContain('Expo needs Node ^22.13.0');
  });

  it("pnpm's isolated layout: @expo/metro-runtime resolves from the installed expo", async () => {
    await write('pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n");
    await write('apps/demo/package.json', { name: 'demo' });
    const store = (name: string) => `node_modules/.pnpm/${name.replace('/', '+')}@1/node_modules`;
    // expo's own folder in the store has its dependencies as siblings; the app links its own.
    for (const name of ['expo', 'react-native-web']) {
      await write(`${store(name)}/${name}/package.json`, { name });
      await link(`${store(name)}/${name}`, `apps/demo/node_modules/${name}`);
    }
    // Only the indirect dependency may come from expo: react-dom must resolve from the app.
    await write(`${store('expo')}/react-dom/package.json`, { name: 'react-dom' });
    const ok: Runner = async () => ({ exitCode: 0, stdout: '58.0.0', stderr: '' });
    const check = () => checkToolchain(p('apps/demo'), { nodeVersion: 'v22.14.0', run: ok });
    expect((await check()).message).toBe(
      `Missing for the web build: react-dom, @expo/metro-runtime. ${WEB_PACKAGES_FIX}`,
    );
    await write(`${store('expo')}/@expo/metro-runtime/package.json`, {
      name: '@expo/metro-runtime',
    });
    await write(`${store('react-dom')}/react-dom/package.json`, { name: 'react-dom' });
    await link(`${store('react-dom')}/react-dom`, 'apps/demo/node_modules/react-dom');
    expect(await check()).toEqual({ ok: true });
  });
});

describe('workspaceMembers and monorepoPaths (what Metro watches)', () => {
  it('expands the patterns to folders with a package.json; skips node_modules, dot folders and negations', async () => {
    await write('package.json', {
      name: 'root',
      workspaces: ['apps/*', 'packages/**', '!packages/private'],
    });
    await write('apps/demo/package.json', { name: 'demo' });
    await write('apps/demo/.tapframe/build-x/package.json', { name: 'demo' });
    await write('apps/notes/README.md', 'no package.json');
    await write('packages/ui/package.json', { name: 'ui' });
    await write('packages/group/icons/package.json', { name: 'icons' });
    await write('packages/ui/node_modules/dep/package.json', { name: 'dep' });
    await write('packages/private/package.json', { name: 'private' });
    const ws = await findWorkspace(p('apps/demo'));
    expect(ws).not.toBeNull();
    expect((await workspaceMembers(ws as Workspace)).sort()).toEqual(
      [p('apps/demo'), p('packages/group/icons'), p('packages/ui')].sort(),
    );
  });

  it('watches the node_modules above the app and the other members, never the app itself', async () => {
    await npmWorkspace();
    await write('packages/ui/package.json', { name: 'ui' });
    await mkdir(p('node_modules'), { recursive: true });
    const work = p('apps/demo/.tapframe/build-1');
    const ws = await findWorkspace(p('apps/demo'));
    expect(await monorepoPaths(p('apps/demo'), work, ws)).toEqual({
      watchFolders: [p('node_modules'), p('packages/ui')],
      nodeModulesPaths: [join(work, 'node_modules'), p('node_modules')],
    });
    expect(await monorepoPaths(p('apps/demo'), work, null)).toBeNull();
  });

  it('an app that is the workspace root: only its member packages (its node_modules is linked)', async () => {
    await write('package.json', { name: 'app', workspaces: ['packages/*', '.'] });
    await write('packages/ui/package.json', { name: 'ui' });
    await mkdir(p('node_modules'), { recursive: true });
    const work = p('.tapframe/build-1');
    expect(await monorepoPaths(dir, work, await findWorkspace(dir))).toEqual({
      watchFolders: [p('packages/ui')],
      nodeModulesPaths: [join(work, 'node_modules')],
    });
  });

  it('the generated Metro config adds them after the app’s own, without duplicates', async () => {
    type MetroConfig = {
      watchFolders: string[];
      resolver: { nodeModulesPaths?: string[]; other?: number };
    };
    const shims = p('rn-shims');
    const work = p('apps/demo/.tapframe/build-1');
    await mkdir(shims, { recursive: true });
    await write(
      'apps/demo/.tapframe/build-1/metro.config.js',
      `module.exports = { watchFolders: [${JSON.stringify(p('node_modules'))}], resolver: { other: 1, nodeModulesPaths: ['/own'] } };`,
    );
    const monorepo = {
      watchFolders: [p('node_modules'), p('packages/ui')],
      nodeModulesPaths: [join(work, 'node_modules'), p('node_modules')],
    };
    await writeMetroOverride(work, shims, monorepo);
    await writeShimMap(work, {});
    const load = requireFresh(join(work, 'metro.config.js')) as (
      d: unknown,
    ) => Promise<MetroConfig>;
    const config = await load({});
    expect(config.watchFolders).toEqual([p('node_modules'), p('packages/ui'), shims]);
    expect(config.resolver.other).toBe(1);
    expect(config.resolver.nodeModulesPaths).toEqual(['/own', ...monorepo.nodeModulesPaths]);
  });

  it('outside a workspace the generated Metro config leaves nodeModulesPaths alone', async () => {
    const shims = p('rn-shims');
    const work = p('app/.tapframe/build-1');
    await mkdir(shims, { recursive: true });
    await write('app/.tapframe/build-1/metro.config.js', 'module.exports = { resolver: {} };');
    await writeMetroOverride(work, shims);
    await writeShimMap(work, {});
    const load = requireFresh(join(work, 'metro.config.js')) as (
      d: unknown,
    ) => Promise<{ watchFolders: string[]; resolver: object }>;
    const config = await load({});
    expect(config.watchFolders).toEqual([shims]);
    expect(config.resolver).not.toHaveProperty('nodeModulesPaths');
  });
});
