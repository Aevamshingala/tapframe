// `tapframe build` (spec › CLI package › Build pipeline): config → adapter → temp workspace → scan →
// framework build → client scripts → seeds → manifest + pack → dist/. Reads the real project only;
// every write goes to <project>/.tapframe/build-<id>/ (deleted afterwards) and the output folder.
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  assertExpoInstalled,
  checkToolchain,
  createExpoAdapter,
  detectProject,
  readAppInfo,
  scan,
} from '@tapframe/adapter-expo';
import {
  createWorkspace,
  injectClient,
  pack,
  readDirFiles,
  removeWorkspace,
  type BuildOutput,
  type LoadedConfig,
  type ModuleReport,
  type PackInput,
} from '@tapframe/core';
import { devices } from '@tapframe/devices';
import type { Look } from '../args.js';
import { SHIMS_DIR } from '../assets.js';
import { loadProjectConfig } from '../config.js';
import { CliError, EXIT, type ExitCode } from '../errors.js';
import type { Logger } from '../logger.js';

export const DEFAULT_OUT_DIR = 'dist';
export const DEFAULT_STATUS_BAR = { style: 'dark-content', background: '#ffffff' } as const;
type Config = LoadedConfig['config'];
type ManifestInput = PackInput['manifest'];
const POSTER_TYPES = ['.webp', '.png', '.jpg', '.jpeg'];

export type BuildOptions = {
  projectDir: string;
  out?: string;
  device?: string;
  look?: Look;
  zipExt?: boolean;
  keepTemp?: boolean;
  cliVersion: string;
};

/** Everything the pipeline calls into the adapter for; tests pass fakes. */
export type BuildAdapter = {
  detectProject(dir: string): Promise<'expo' | 'react-native' | false>;
  assertExpoInstalled(dir: string): void;
  checkToolchain(dir: string): Promise<{ ok: boolean; message?: string }>;
  readAppInfo(dir: string): Promise<{ name: string; id: string; version: string }>;
  scan(dir: string, config?: Config): Promise<ModuleReport[]>;
  build: ReturnType<typeof createExpoAdapter>['build'];
};

export const expoBuildAdapter = (shimsDir = SHIMS_DIR): BuildAdapter => ({
  detectProject,
  assertExpoInstalled,
  checkToolchain: (dir) => checkToolchain(dir),
  readAppInfo: (dir) => readAppInfo(dir),
  scan,
  build: createExpoAdapter({ shimsDir }).build,
});

export type BuildResult = { path: string; bytes: number; buildId: string };

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A ULID: 48-bit time + 80 random bits, Crockford base32 (26 chars, sorts by time). */
export function newBuildId(now = Date.now(), random: Uint8Array = randomBytes(10)): string {
  let time = '';
  for (let t = now, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  let bits = 0n;
  for (const byte of random) bits = (bits << 8n) | BigInt(byte);
  let rand = '';
  for (let i = 0; i < 16; i++, bits >>= 5n) rand = CROCKFORD[Number(bits & 31n)] + rand;
  return time + rand;
}

/** `<id>-<version>-<shortBuildId>.tapframe` (or `.tapframe.zip`), safe as a file name. */
export function outputFileName(id: string, version: string, buildId: string, zipExt = false) {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '') || 'app';
  return `${safe(id)}-${safe(version)}-${buildId.slice(-8).toLowerCase()}.tapframe${zipExt ? '.zip' : ''}`;
}

/** A project-relative path from the config, resolved; refuses paths that leave the project. */
export function projectPath(projectDir: string, value: string, field: string): string {
  const root = resolve(projectDir);
  const full = resolve(root, value);
  const rel = relative(root, full);
  if (isAbsolute(value) || rel === '' || rel.startsWith('..') || rel.split(sep).includes('..')) {
    throw new CliError(
      EXIT.invalid,
      `${field}: "${value}" must be a path inside the project.`,
      `Use a path relative to the project folder, e.g. "demo/${field.split('.').pop()}".`,
    );
  }
  return full;
}

async function readProjectFile(projectDir: string, value: string, field: string) {
  const path = projectPath(projectDir, value, field);
  try {
    return new Uint8Array(await readFile(path));
  } catch {
    throw new CliError(
      EXIT.invalid,
      `${field}: "${value}" wasn't found.`,
      `Check the path in tapframe.config.json (it's relative to the project folder).`,
    );
  }
}

/** Build pipeline step 7: seed files and the poster, keyed by zip path. */
export async function collectSeeds(
  projectDir: string,
  config: Config,
): Promise<{
  files: Map<string, Uint8Array>;
  storage?: string;
  network?: string;
  poster?: string;
}> {
  const files = new Map<string, Uint8Array>();
  const out: { storage?: string; network?: string; poster?: string } = {};
  if (config.seed.storage) {
    files.set(
      'seed/storage.json',
      await readProjectFile(projectDir, config.seed.storage, 'seed.storage'),
    );
    out.storage = 'seed/storage.json';
  }
  if (config.seed.network) {
    files.set(
      'seed/network.har',
      await readProjectFile(projectDir, config.seed.network, 'seed.network'),
    );
    out.network = 'seed/network.har';
  }
  if (config.seed.files) {
    const dir = projectPath(projectDir, config.seed.files, 'seed.files');
    if (!(await stat(dir).catch(() => undefined))?.isDirectory()) {
      throw new CliError(
        EXIT.invalid,
        `seed.files: "${config.seed.files}" isn't a folder in the project.`,
        'Point seed.files at a folder of sample files, relative to the project folder.',
      );
    }
    for (const [path, data] of await readDirFiles(dir, 'seed/files/')) files.set(path, data);
  }
  if (config.poster) {
    const ext = extname(config.poster).toLowerCase();
    if (!POSTER_TYPES.includes(ext)) {
      throw new CliError(
        EXIT.invalid,
        `poster: "${config.poster}" isn't a WebP, PNG or JPEG image.`,
        'Use a .webp, .png or .jpg file for the poster.',
      );
    }
    out.poster = `poster${ext}`;
    files.set(out.poster, await readProjectFile(projectDir, config.poster, 'poster'));
  }
  return { files, ...out };
}

/** Build pipeline step 8: the manifest (format 1). */
export function buildManifest(input: {
  config: Config;
  app: { name: string; id: string; version: string };
  framework: 'expo' | 'react-native';
  buildId: string;
  createdAt: string;
  cliVersion: string;
  modules: readonly ModuleReport[];
  statusBar?: BuildOutput['statusBar'];
  seeds: { storage?: string; network?: string; poster?: string };
}): ManifestInput {
  const { config, app, seeds } = input;
  const shims: ManifestInput['shims'] = {};
  for (const m of input.modules) {
    if (m.status !== 'shimmed' || !m.shim) continue;
    const entry = config.shims[m.name];
    shims[m.name] = {
      shim: m.shim,
      ...(entry?.mode !== undefined ? { mode: entry.mode } : {}),
      ...(entry?.options !== undefined ? { options: entry.options } : {}),
    };
  }
  return {
    format: 1,
    id: app.id,
    name: app.name,
    version: app.version,
    buildId: input.buildId,
    createdAt: input.createdAt,
    cliVersion: input.cliVersion,
    framework: input.framework,
    runtime: 'web',
    entry: 'app/index.html',
    basePath: '/app/',
    device: { preset: config.device },
    platformLook: config.look,
    statusBar: config.statusBar ?? input.statusBar ?? { ...DEFAULT_STATUS_BAR },
    shims,
    seed: {
      ...(seeds.storage ? { storage: seeds.storage } : {}),
      ...(seeds.network ? { network: seeds.network } : {}),
      networkPolicy: config.seed.networkPolicy,
      liveHosts: config.seed.liveHosts,
      ignoreParams: config.seed.ignoreParams,
    },
    session: config.session,
    startPath: config.startPath,
    exclude: config.exclude,
    ...(seeds.poster ? { poster: seeds.poster } : {}),
  };
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Runs the pipeline; returns where the file went. Throws CliError / CoreError on failure. */
export async function buildProject(
  opts: BuildOptions,
  log: Logger,
  adapter: BuildAdapter = expoBuildAdapter(),
  now: () => Date = () => new Date(),
): Promise<BuildResult> {
  const projectDir = resolve(opts.projectDir);
  // 1. Config, with flags on top.
  const loaded = await loadProjectConfig(projectDir, log);
  const config: Config = {
    ...loaded.config,
    ...(opts.device !== undefined ? { device: opts.device } : {}),
    ...(opts.look !== undefined ? { look: opts.look } : {}),
  };
  if (!Object.prototype.hasOwnProperty.call(devices, config.device)) {
    throw new CliError(
      EXIT.invalid,
      `device: '${config.device}' isn't a device preset.`,
      `Set "device" in tapframe.config.json to one of: ${Object.keys(devices).join(', ')}.`,
    );
  }

  // 2. Framework and toolchain.
  const framework = await adapter.detectProject(projectDir);
  if (!framework) {
    throw new CliError(
      EXIT.unsupported,
      `No Expo or React Native project found in ${projectDir}.`,
      "Run tapframe build in your app's root folder, the one whose package.json lists expo (or react-native and react-native-web).",
    );
  }
  if (framework === 'react-native') await adapter.assertExpoInstalled(projectDir);
  const toolchain = await adapter.checkToolchain(projectDir);
  if (!toolchain.ok) {
    throw new CliError(EXIT.toolchain, toolchain.message ?? 'The Expo toolchain is missing.');
  }

  // 4 (before copying anything). Blocking modules stop the build.
  const modules = await adapter.scan(projectDir, config);
  const blocking = modules.filter((m) => m.status === 'blocking');
  if (blocking.length > 0) {
    throw new CliError(
      EXIT.unsupported,
      `${blocking.length === 1 ? 'A dependency blocks' : `${blocking.length} dependencies block`} the web build.`,
      'Follow the note on each line (tapframe doctor shows the full report), then build again.',
      blocking.map((m) => `${m.name}: ${m.note ?? 'no web support'}`),
    );
  }

  const info = await adapter.readAppInfo(projectDir);
  const app = { name: config.name ?? info.name, id: config.id ?? info.id, version: info.version };
  if (!/^[a-z0-9_.-]+$/i.test(app.id)) {
    throw new CliError(
      EXIT.invalid,
      `The app id "${app.id}" can only use letters, digits, dots, dashes and underscores.`,
      'Set "id" in tapframe.config.json, e.g. "com.example.app".',
    );
  }
  if (app.name.length > 60) {
    throw new CliError(
      EXIT.invalid,
      `The app name is ${app.name.length} characters; the limit is 60.`,
      'Set a shorter "name" in tapframe.config.json.',
    );
  }
  // Seeds are read before the slow framework build, so a wrong path fails fast.
  const seeds = await collectSeeds(projectDir, config);

  // 3. Workspace.
  const buildId = newBuildId(now().getTime());
  const workDir = await createWorkspace({ projectDir, buildId, linkNodeModules: true });
  try {
    // 5. Framework build.
    log.info(`Building the web app with Expo (this can take a few minutes)…`);
    const output = await adapter.build({ projectDir, workDir, config, buildId, log });
    // 6. Client scripts.
    await injectClient(output.webDir);

    // 7–8. Files, manifest, pack.
    const files = await readDirFiles(output.webDir, 'app/');
    for (const [path, data] of seeds.files) files.set(path, data);
    const manifest = buildManifest({
      config,
      app,
      framework,
      buildId,
      createdAt: now().toISOString(),
      cliVersion: opts.cliVersion,
      modules,
      ...(output.statusBar ? { statusBar: output.statusBar } : {}),
      seeds,
    });
    const packed = pack({ manifest, files });
    for (const warning of packed.warnings) log.warn(warning);

    // 9. Output.
    const outDir = resolve(projectDir, opts.out ?? DEFAULT_OUT_DIR);
    await mkdir(outDir, { recursive: true });
    const path = join(outDir, outputFileName(app.id, app.version, buildId, opts.zipExt));
    await writeFile(path, packed.data);
    return { path, bytes: packed.data.byteLength, buildId };
  } finally {
    // 10. Clean up.
    if (opts.keepTemp) log.info(`Kept the build folder: ${workDir}`);
    else {
      // A folder that can't be deleted doesn't undo the build; say where it is.
      await removeWorkspace(projectDir, workDir).catch((error: unknown) =>
        log.warn(
          `Couldn't delete the build folder ${workDir} (${(error as Error).message}). Delete it by hand; .tapframe/ is in .gitignore.`,
        ),
      );
    }
  }
}

export async function runBuild(
  opts: BuildOptions,
  log: Logger,
  adapter?: BuildAdapter,
): Promise<ExitCode> {
  const result = await buildProject(opts, log, adapter);
  const shown = relative(resolve(opts.projectDir), result.path);
  log.success(
    `Built ${shown.startsWith('..') ? result.path : shown} (${formatSize(result.bytes)})`,
  );
  return EXIT.ok;
}
