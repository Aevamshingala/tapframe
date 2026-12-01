// Spec › Flutter adapter › build: shim sources, dependency overrides, fallback font, pub get,
// `flutter build web`, service worker removal and status bar. Writes only inside `ctx.workDir`.
import { access, copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { CoreError, type BuildContext, type BuildOutput } from '@tapframe/core';
import { isMap, isScalar, isSeq, parseDocument, type Document } from 'yaml';
import { obj, readYamlFile, str } from './pubspec.js';
import { lastLines, runProcess, type Runner } from './run.js';
import { REGISTRY } from './registry.js';
import { PUB_GET_ARGS, scanProject, type ScannedModule } from './scan.js';
import { readFlutterVersion } from './toolchain.js';
import { atLeast, majorLabel, parseVersion } from './versions.js';

/** Build step 8, relative to the workspace. */
export const WEB_DIR = join('build', 'web');
/** Step 1: where the shim packages go in the workspace (relative paths in the overrides). */
export const WORKSPACE_SHIMS = '.tapframe/shims';
/** Step 3. */
export const FONT_DIR = 'tapframe_fonts';
export const ROBOTO_FILE = 'Roboto-Regular.ttf';
export const ROBOTO_FAMILY = 'Roboto';
/** The font's licence files, shipped next to it in the built app (Apache-2.0 § 4). */
export const ROBOTO_LICENSE_FILES = ['LICENSE.txt', 'NOTICE.md'] as const;
/** From this version a no-CDN build bundles Roboto itself (Spike 2). */
export const ROBOTO_BUNDLED_SINCE = '3.47.0';
/** Step 5. Each flag is checked against `flutter build web -h` first. */
export const BASE_HREF = '/app/';
export type BuildFlag = { args: readonly string[]; why: string };
/**
 * Essential: without one the demo would be wrong or wouldn't start, so a version that lacks it
 * stops the build (exit 4) instead of building without it (DECISIONS M2.3-a).
 */
export const ESSENTIAL_FLAGS: readonly BuildFlag[] = [
  { args: ['--release'], why: 'the demo is a release build' },
  { args: ['--base-href', BASE_HREF], why: `the demo is served from ${BASE_HREF}` },
  {
    args: ['--dart-define=TAPFRAME=true'],
    why: 'the app and the shims read TAPFRAME=true to know they run as a demo',
  },
  {
    args: ['--no-web-resources-cdn'],
    why: "without it the app downloads its renderer from Google, which the demo blocks, so it doesn't start",
  },
];
export const WASM_FLAG: BuildFlag = {
  args: ['--wasm'],
  why: 'flutter.wasm is true in tapframe.config.json',
};
/** Optional: added only when the version has it; nothing is lost without it (DECISIONS M2.1-e). */
export const OPTIONAL_FLAGS = [['--no-wasm-dry-run']] as const;
export const HELP_ARGS = ['build', 'web', '-h'] as const;
/** A cold release build took 58–81 s in Spike 2; large apps take much longer. */
export const BUILD_TIMEOUT_MS = 20 * 60_000;
export const DEFAULT_STATUS_BAR: NonNullable<BuildOutput['statusBar']> = {
  style: 'dark-content',
  background: '#ffffff',
};

export type BuildDeps = {
  /** The CLI's `assets/dart-shims/` folder: `<plugin>/v<major>/` Dart packages. */
  shimsDir: string;
  /** The CLI's copy of `adapter-flutter/assets/fonts/` (font, LICENSE.txt, NOTICE.md). */
  fontsDir: string;
  /** Runs flutter (tests inject a fake). */
  run?: Runner;
};

const BUILD_FIX =
  'Fix the error above (the app should build with flutter build web --release), then run tapframe build again. Use --keep-temp to inspect the build folder.';

// ---- pubspec editing (the workspace copy only) ----

function parseYaml(text: string, file: string): Document {
  // Failsafe: every scalar stays a string, so untouched values are written back as they were.
  const doc = parseDocument(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, {
    schema: 'failsafe',
  });
  if (doc.errors.length > 0) {
    throw new CoreError(
      'unsupported-project',
      `${file} isn't valid YAML: ${doc.errors[0]!.message.split('\n')[0]}`,
      'Fix the YAML syntax (flutter pub get shows the same error), then run the command again.',
    );
  }
  return doc;
}

/** The map at `key`, created when the key is missing or empty (`dependency_overrides:`). */
function mapAt(doc: Document, key: string, file: string) {
  const node = doc.get(key, true);
  if (isMap(node)) return node;
  if (node === undefined || (isScalar(node) && (node.value === null || node.value === ''))) {
    const created = doc.createNode({});
    doc.set(key, created);
    return created;
  }
  throw new CoreError(
    'unsupported-project',
    `${file}: ${key} isn't a map.`,
    `Fix ${key} in ${file} (flutter pub get shows the same error), then build again.`,
  );
}

const PATH_SECTIONS = ['dependencies', 'dev_dependencies', 'dependency_overrides'];

/**
 * The workspace sits in `<project>/.tapframe/build-<id>/`, so a relative `path:` dependency that
 * points outside the project would miss. Those become absolute (pointing at the same folder);
 * paths inside the project stay relative, to the copied package. Returns true when anything changed.
 */
export function absolutizeOutsidePaths(doc: Document, projectDir: string): boolean {
  let changed = false;
  for (const section of PATH_SECTIONS) {
    const deps = doc.get(section);
    if (!isMap(deps)) continue;
    for (const pair of deps.items) {
      if (!isMap(pair.value)) continue;
      const path = pair.value.get('path');
      if (typeof path !== 'string' || isAbsolute(path)) continue;
      const full = resolve(projectDir, path);
      const rel = relative(resolve(projectDir), full);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        pair.value.set('path', full);
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Step 2: `dependency_overrides` entries for the shims. An override the app already has wins
 * (scan reports that plugin as not shimmed, so it isn't passed in); returns the names added.
 */
export function addShimOverrides(
  doc: Document,
  plugins: readonly string[],
  file = 'pubspec.yaml',
): string[] {
  if (plugins.length === 0) return [];
  const overrides = mapAt(doc, 'dependency_overrides', file);
  const added: string[] = [];
  for (const name of plugins) {
    if (overrides.has(name)) continue;
    overrides.set(name, doc.createNode({ path: `${WORKSPACE_SHIMS}/${name}` }));
    added.push(name);
  }
  return added;
}

/** True when `flutter.fonts` declares a `Roboto` family. */
export function declaresRoboto(doc: Document): boolean {
  const fonts = doc.getIn(['flutter', 'fonts']);
  if (!isSeq(fonts)) return false;
  return fonts.items.some((item) => isMap(item) && item.get('family') === ROBOTO_FAMILY);
}

/** Step 3: declares the bundled Roboto family, merged into any `flutter.fonts` list. */
export function addRobotoFont(doc: Document): void {
  const flutter = mapAt(doc, 'flutter', 'pubspec.yaml');
  const entry = doc.createNode({
    family: ROBOTO_FAMILY,
    fonts: [{ asset: `${FONT_DIR}/${ROBOTO_FILE}` }],
  });
  const fonts = flutter.get('fonts', true);
  if (isSeq(fonts)) fonts.add(entry);
  else flutter.set('fonts', doc.createNode([entry]));
}

/** Step 3 applies below 3.47 only. */
export function needsRoboto(flutterVersion: string): boolean {
  const v = parseVersion(flutterVersion);
  return v !== null && !atLeast(v, parseVersion(ROBOTO_BUNDLED_SINCE)!);
}

// ---- flags ----

/** Every flag `flutter build web -h` lists; `--[no-]x` gives both `--x` and `--no-x`. */
export function parseHelpFlags(help: string): Set<string> {
  const flags = new Set<string>();
  for (const m of help.matchAll(/(?:^|\s)--(\[no-\])?([a-z0-9][a-z0-9-]*)/gm)) {
    flags.add(`--${m[2]}`);
    if (m[1]) flags.add(`--no-${m[2]}`);
  }
  return flags;
}

/** A flag's name as `-h` lists it (`--dart-define=TAPFRAME=true` → `--dart-define`). */
const flagName = (args: readonly string[]) => args[0]!.split('=')[0]!;

/**
 * Step 5's arguments. With no flag list (help failed or printed nothing), the essential flags are
 * passed as they are and the optional ones left out. `missing` lists essential flags this version
 * doesn't have; the build must not run without them.
 */
export function buildWebArgs(
  available: ReadonlySet<string> | null,
  wasm: boolean,
): { args: string[]; missing: BuildFlag[] } {
  const args: string[] = ['build', 'web'];
  const missing: BuildFlag[] = [];
  for (const flag of [...ESSENTIAL_FLAGS, ...(wasm ? [WASM_FLAG] : [])]) {
    if (available === null || available.has(flagName(flag.args))) args.push(...flag.args);
    else missing.push(flag);
  }
  if (available !== null) {
    for (const flag of OPTIONAL_FLAGS) if (available.has(flag[0])) args.push(...flag);
  }
  return { args, missing };
}

/** Exit 4 naming each essential flag the version lacks and why it's needed. */
export function missingFlagsError(flutterVersion: string, missing: readonly BuildFlag[]) {
  const names = missing.map((f) => flagName(f.args));
  const onlyWasm = missing.every((f) => f === WASM_FLAG);
  return new CoreError(
    'toolchain-missing',
    `Flutter ${flutterVersion}'s flutter build web has no ${names.join(', ')} option${names.length === 1 ? '' : 's'}, which tapframe needs, so the build stopped.`,
    onlyWasm
      ? 'Use a Flutter version with --wasm, or set flutter.wasm to false in tapframe.config.json, then build again.'
      : `Use a Flutter version that has ${names.length === 1 ? 'it' : 'them'} (3.22 and newer were tested), then build again.`,
    missing.map((f) => `${flagName(f.args)}: ${f.why}`),
  );
}

// ---- service worker (step 6) ----

const SW_SETTINGS = /serviceWorkerSettings\s*:\s*\{[^{}]*\}\s*,?/g;
const LOADER_CALL = /_flutter\.loader\.load\s*\(/;
/** The pre-3.22 template's call, which takes a `serviceWorker` option. */
const LEGACY_CALL = /_flutter\.loader\.loadEntrypoint\s*\(/;
/** flutter.js's own parameter list (`async load({serviceWorkerSettings:e,…})`), not a setting. */
const LOADER_PARAMS = /async\s+load\s*\(\s*\{\s*serviceWorkerSettings\s*:/g;

/** Removes `serviceWorkerSettings: {...}` from Flutter's loader call. */
export function stripServiceWorkerSettings(js: string): string {
  return js.replace(SW_SETTINGS, '');
}

/**
 * Deletes `flutter_service_worker.js` and the registration in `flutter_bootstrap.js` (or inline in a
 * custom index.html). Returns a warning when Flutter's loader call isn't found in either file.
 */
export async function removeServiceWorker(webDir: string): Promise<string | null> {
  await rm(join(webDir, 'flutter_service_worker.js'), { force: true });
  let loaderFound = false;
  let leftOver = false;
  for (const file of ['flutter_bootstrap.js', 'index.html']) {
    const path = join(webDir, file);
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch {
      continue;
    }
    if (LOADER_CALL.test(text)) loaderFound = true;
    const stripped = stripServiceWorkerSettings(text);
    if (stripped !== text) await writeFile(path, stripped);
    // Settings written another way (a variable), or the old call: the registration may remain.
    const settingsLeft = /serviceWorkerSettings/.test(stripped.replace(LOADER_PARAMS, ''));
    if (settingsLeft || LEGACY_CALL.test(stripped)) leftOver = true;
  }
  if (loaderFound && !leftOver) return null;
  return "Couldn't find Flutter's service worker registration in web/index.html. If your index.html registers a service worker, remove that: tapframe's own service worker serves the demo.";
}

// ---- build ----

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

/** The Flutter and Dart versions the build uses (`flutter --version --machine`). */
export type Toolchain = { flutter: string; dart?: string };

/** The lowest Flutter and Dart a shim's pubspec allows (`>=x.y.z` or `^x.y.z`). */
export async function shimFloors(dir: string): Promise<{ flutter?: string; dart?: string }> {
  const env = obj(obj(await readYamlFile(join(dir, 'pubspec.yaml'))).environment);
  const floor = (v: unknown) => /(?:\^|>=\s*)(\d+\.\d+\.\d+)/.exec(str(v) ?? '')?.[1];
  return { flutter: floor(env.flutter), dart: floor(env.sdk) };
}

/** `version` (e.g. `3.4.4`, or `3.5.0 (build …)`) is `floor` or newer; unknown → true. */
function meets(version: string | undefined, floor: string | undefined): boolean {
  const v = version ? parseVersion(version.split(/\s/)[0]!) : null;
  const f = floor ? parseVersion(floor) : null;
  return !v || !f || atLeast(v, f);
}

/** The higher of two versions (either may be missing). */
function higher(a: string | undefined, b: string | undefined): string | undefined {
  if (!a || !b) return a ?? b;
  return meets(a, b) ? a : b;
}

/**
 * Step 1: copies each shimmed plugin's shim package. A shim needs the Flutter and Dart its
 * pubspec allows (it's the latest release of its major, DECISIONS M2.4-c), so a shim newer than
 * [toolchain] stops the build (exit 4) before anything is copied. Returns the plugins copied.
 */
export async function copyShims(
  modules: readonly ScannedModule[],
  shimsDir: string,
  workDir: string,
  toolchain?: Toolchain,
): Promise<string[]> {
  const found: [string, string][] = [];
  const missing: string[] = [];
  const tooNew: string[] = [];
  let neededFlutter: string | undefined;
  for (const m of modules) {
    if (m.status !== 'shimmed') continue;
    const label = m.version ? majorLabel(m.version) : null;
    const from = label ? join(shimsDir, m.name, `v${label}`) : null;
    if (!from || !(await exists(join(from, 'pubspec.yaml')))) {
      missing.push(`${m.name}${label ? ` ${label}.x` : ''}`);
      continue;
    }
    const floors = await shimFloors(from);
    // A Dart floor can need a newer Flutter than the pubspec's own `flutter` floor (registry).
    const flutterNeeded = higher(floors.flutter, REGISTRY[m.name]?.requires[label!]?.flutter);
    if (
      toolchain &&
      (!meets(toolchain.flutter, floors.flutter) || !meets(toolchain.dart, floors.dart))
    ) {
      tooNew.push(
        `${m.name} ${label}.x: the shim needs Flutter ${flutterNeeded ?? '?'} (Dart ${floors.dart ?? '?'}) or newer`,
      );
      // The highest Flutter any of them needs.
      neededFlutter = higher(neededFlutter, flutterNeeded);
      continue;
    }
    found.push([m.name, from]);
  }
  if (missing.length > 0) {
    throw new CoreError(
      'unsupported-project',
      `No Dart shim is available yet for: ${missing.join(', ')}.`,
      `Remove ${missing.length === 1 ? 'it' : 'them'} from the app for the demo, or use a tapframe version that ships ${missing.length === 1 ? 'this shim' : 'these shims'}.`,
      missing.map((name) => `${name}: no Dart shim in this tapframe install`),
    );
  }
  if (tooNew.length > 0) {
    const dart = toolchain?.dart ? ` (Dart ${toolchain.dart.split(/\s/)[0]})` : '';
    throw new CoreError(
      'toolchain-missing',
      `${tooNew.length === 1 ? 'A Dart shim needs' : `${tooNew.length} Dart shims need`} a newer Flutter than ${toolchain!.flutter}${dart}.`,
      `Build the demo with Flutter ${neededFlutter ?? 'the version listed'} or newer (flutter upgrade), then build again.`,
      tooNew,
    );
  }
  for (const [name, from] of found) {
    await cp(from, join(workDir, WORKSPACE_SHIMS, name), { recursive: true });
  }
  return found.map(([name]) => name);
}

/** Where step 2's overrides go: pubspec_overrides.yaml when it has its own section (pub uses it). */
async function overridesFile(workDir: string): Promise<string> {
  const path = join(workDir, 'pubspec_overrides.yaml');
  if (!(await exists(path))) return 'pubspec.yaml';
  const doc = parseYaml(await readFile(path, 'utf8'), 'pubspec_overrides.yaml');
  return doc.has('dependency_overrides') ? 'pubspec_overrides.yaml' : 'pubspec.yaml';
}

/** Steps 1–3: shim packages, overrides, outside paths and the fallback font. */
export async function prepareWorkspace(
  ctx: Pick<BuildContext, 'projectDir' | 'workDir' | 'log'>,
  modules: readonly ScannedModule[],
  flutterVersion: string,
  deps: Pick<BuildDeps, 'shimsDir' | 'fontsDir'>,
  dartVersion?: string,
): Promise<{ shims: string[]; roboto: boolean }> {
  const { projectDir, workDir, log } = ctx;
  const shims = await copyShims(modules, deps.shimsDir, workDir, {
    flutter: flutterVersion,
    ...(dartVersion ? { dart: dartVersion } : {}),
  });
  const target = await overridesFile(workDir);
  let roboto = false;
  for (const file of ['pubspec.yaml', 'pubspec_overrides.yaml']) {
    const path = join(workDir, file);
    if (!(await exists(path))) continue;
    const doc = parseYaml(await readFile(path, 'utf8'), file);
    let changed = absolutizeOutsidePaths(doc, projectDir);
    if (file === target && addShimOverrides(doc, shims, file).length > 0) changed = true;
    if (file === 'pubspec.yaml' && needsRoboto(flutterVersion) && !declaresRoboto(doc)) {
      addRobotoFont(doc);
      await mkdir(join(workDir, FONT_DIR), { recursive: true });
      await copyFile(join(deps.fontsDir, ROBOTO_FILE), join(workDir, FONT_DIR, ROBOTO_FILE));
      roboto = true;
      changed = true;
    }
    if (changed) await writeFile(path, doc.toString());
  }
  log.debug(`Shims: ${shims.length > 0 ? shims.join(', ') : 'none'}`);
  if (roboto) log.debug(`Added the ${ROBOTO_FAMILY} fallback font (Flutter ${flutterVersion})`);
  return { shims, roboto };
}

/** The Flutter adapter's `build` (spec › Adapter interface). */
export async function build(ctx: BuildContext, deps: BuildDeps): Promise<BuildOutput> {
  const { workDir, log } = ctx;
  const run = deps.run ?? runProcess;
  const onLine = (line: string) => log.debug(line);

  const version = await readFlutterVersion(workDir, run);
  if (version.kind !== 'ok') {
    throw new CoreError(
      'toolchain-missing',
      "flutter --version --machine didn't report a Flutter version.",
      'Run tapframe doctor, fix what it shows, then build again.',
      version.kind === 'failed' ? version.output : [],
    );
  }
  const flutterVersion = version.flutter.version;

  // 5 (checked first, so a version missing an essential flag fails before the slow steps).
  const help = await run('flutter', HELP_ARGS, workDir);
  const flags = help.exitCode === 0 ? parseHelpFlags(help.stdout) : new Set<string>();
  const { args, missing } = buildWebArgs(flags.size > 0 ? flags : null, ctx.config.flutter.wasm);
  if (missing.length > 0) throw missingFlagsError(flutterVersion, missing);

  const modules = await scanProject(ctx.projectDir, { run });
  const { roboto } = await prepareWorkspace(
    ctx,
    modules,
    flutterVersion,
    deps,
    version.flutter.dartSdkVersion,
  );

  // 4. Packages.
  const pub = await run('flutter', PUB_GET_ARGS, workDir, { onLine });
  if (pub.exitCode !== 0) {
    throw new CoreError(
      'framework-build-failed',
      `flutter pub get failed in the build folder (exit code ${pub.exitCode}). Its last lines:`,
      BUILD_FIX,
      lastLines(`${pub.stdout}\n${pub.stderr}`),
    );
  }

  // 5. Build.
  log.debug(`flutter ${args.join(' ')}`);
  const result = await run('flutter', args, workDir, { onLine, timeoutMs: BUILD_TIMEOUT_MS });
  if (result.exitCode !== 0) {
    throw new CoreError(
      'framework-build-failed',
      `flutter build web failed (exit code ${result.exitCode}). Its last lines:`,
      BUILD_FIX,
      lastLines(`${result.stdout}\n${result.stderr}`),
    );
  }
  const webDir = join(workDir, WEB_DIR);
  if (!(await exists(join(webDir, 'index.html')))) {
    throw new CoreError(
      'framework-build-failed',
      'flutter build web finished but wrote no build/web/index.html.',
      BUILD_FIX,
    );
  }

  // 6. Only the runtime's service worker may run.
  const warning = await removeServiceWorker(webDir);
  if (warning) log.warn(warning);

  // The bundled font's licence goes with it (Flutter puts assets under build/web/assets/).
  if (roboto) {
    const dest = join(webDir, 'assets', FONT_DIR);
    await mkdir(dest, { recursive: true });
    for (const file of ROBOTO_LICENSE_FILES) {
      await copyFile(join(deps.fontsDir, file), join(dest, file));
    }
  }

  // 7–8. The CLI applies `statusBar` from tapframe.config.json over this.
  return { webDir, statusBar: { ...DEFAULT_STATUS_BAR } };
}
