// Spec › Flutter adapter › scan: one report per direct dependency (`dependencies` in pubspec.yaml).
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CoreError, type ModuleReport } from '@tapframe/core';
import type { Config } from '@tapframe/schema';
import { isMap, parseDocument } from 'yaml';
import {
  dependencyEntries,
  isObj,
  isSdkDependency,
  obj,
  readPubspec,
  readYamlFile,
  str,
} from './pubspec.js';
import { REGISTRY, requirementNote } from './registry.js';
import { lastLines, runProcess, type Runner } from './run.js';
import { majorLabel } from './versions.js';

export const PACKAGE_CONFIG = join('.dart_tool', 'package_config.json');
export const PUB_GET_ARGS = ['pub', 'get'] as const;
const PUB_GET_FIX = 'Run flutter pub get in the project, then run tapframe doctor again.';

export type ScanDeps = { run?: Runner };

/** Where each package lives and which version pubspec.lock locked. */
export type Resolution = { dirs: Map<string, string>; locked: Map<string, string> };

/**
 * `config` is accepted for the Adapter interface only: Flutter has no generic no-op shim (Dart can't
 * stand in for an arbitrary API the way a JS Proxy can), so `shims.<pkg>.mode` doesn't apply.
 */
export async function scan(
  projectDir: string,
  config?: Config,
  deps: ScanDeps = {},
): Promise<ModuleReport[]> {
  return (await scanProject(projectDir, deps)).map((m) => {
    const report: ModuleReport = { ...m };
    delete (report as ScannedModule).version;
    return report;
  });
}

/** A scan report plus the installed version (build step 1 picks the shim folder by its major). */
export type ScannedModule = ModuleReport & { version?: string };

/** Packages the app overrides itself, in pubspec.yaml or pubspec_overrides.yaml (build step 2). */
export async function userOverrides(projectDir: string): Promise<Set<string>> {
  const names = new Set<string>();
  for (const file of ['pubspec.yaml', 'pubspec_overrides.yaml']) {
    const value = await readYamlFile(join(projectDir, file));
    for (const name of Object.keys(obj(obj(value).dependency_overrides))) names.add(name);
  }
  return names;
}

export async function scanProject(
  projectDir: string,
  deps: ScanDeps = {},
): Promise<ScannedModule[]> {
  const pubspec = await readPubspec(projectDir);
  if (!pubspec) {
    throw new CoreError(
      'unsupported-project',
      `There is no pubspec.yaml in ${projectDir}.`,
      'Run the command in the Flutter project folder.',
    );
  }
  const entries = dependencyEntries(pubspec);
  // Only SDK packages: nothing to resolve, so no pub get.
  const res = entries.some(([, spec]) => !isSdkDependency(spec))
    ? await resolvePackages(projectDir, deps.run ?? runProcess)
    : { dirs: new Map(), locked: new Map() };
  const overridden = await userOverrides(projectDir);
  const reports: ScannedModule[] = [];
  for (const [name, spec] of entries) {
    reports.push(await scanOne(name, spec, res, overridden.has(name)));
  }
  return reports;
}

/** Note for a registry plugin the app overrides itself: its override wins (build step 2). */
export const OWN_OVERRIDE_NOTE =
  "Your dependency_overrides entry is used, so tapframe doesn't shim it.";

async function scanOne(
  name: string,
  spec: unknown,
  res: Resolution,
  overridden: boolean,
): Promise<ScannedModule> {
  if (isSdkDependency(spec)) return { name, status: 'ignored', note: 'Flutter SDK package' };
  const dir = res.dirs.get(name);
  const own = dir ? await readPackagePubspec(dir) : null;
  const version = res.locked.get(name) ?? str(own?.version);
  const entry = REGISTRY[name];
  const r = scanRules(name, dir, own, version, entry && !overridden ? entry : undefined);
  const withNote =
    entry && overridden
      ? { ...r, note: r.note ? `${r.note}. ${OWN_OVERRIDE_NOTE}` : OWN_OVERRIDE_NOTE }
      : r;
  return version ? { ...withNote, version } : withNote;
}

function scanRules(
  name: string,
  dir: string | undefined,
  own: Record<string, unknown> | null,
  version: string | undefined,
  entry: (typeof REGISTRY)[string] | undefined,
): ModuleReport {
  // 1–2. Shim registry, for the locked major only.
  if (entry) {
    const label = version ? majorLabel(version) : null;
    if (!label) {
      return {
        name,
        status: 'blocking',
        note: `Its installed version isn't known. ${PUB_GET_FIX}`,
      };
    }
    if (entry.majors.includes(label)) {
      const req = entry.requires[label];
      return req
        ? { name, status: 'shimmed', shim: entry.shim, note: requirementNote(req) }
        : { name, status: 'shimmed', shim: entry.shim };
    }
    const supported = entry.majors.map((m) => `${m}.x`).join(' or ');
    return {
      name,
      status: 'blocking',
      note: `tapframe supports ${name} ${supported}; you have ${label}.x`,
    };
  }

  if (!dir) {
    return {
      name,
      status: 'blocking',
      note: `Not in .dart_tool/package_config.json. ${PUB_GET_FIX}`,
    };
  }
  if (!own) {
    return { name, status: 'blocking', note: `Its pubspec.yaml couldn't be read. ${PUB_GET_FIX}` };
  }
  const plugin = obj(own.flutter).plugin;
  if (isObj(plugin)) {
    // 3. A plugin that declares web (its own implementation or an endorsed web package).
    if ('web' in obj(obj(plugin).platforms)) {
      return { name, status: 'web', note: 'Flutter plugin with web support' };
    }
    // 4. A plugin without web.
    return {
      name,
      status: 'blocking',
      note: 'It is a Flutter plugin without web support, and tapframe has no shim for it.',
    };
  }
  // 5. Pure Dart.
  return { name, status: 'web' };
}

/** A package's own pubspec.yaml; null when missing or unreadable. */
async function readPackagePubspec(dir: string): Promise<Record<string, unknown> | null> {
  try {
    const value = await readYamlFile(join(dir, 'pubspec.yaml'));
    return value === null ? null : obj(value);
  } catch {
    return null;
  }
}

/** The project's resolution, or one made by `flutter pub get` in a temp copy when it has none. */
export async function resolvePackages(projectDir: string, run: Runner): Promise<Resolution> {
  const config = join(projectDir, PACKAGE_CONFIG);
  const dirs = await readPackageConfig(config);
  if (dirs) return { dirs, locked: await readLock(join(projectDir, 'pubspec.lock')) };
  return pubGetInTempCopy(projectDir, run);
}

/**
 * Package name → folder, from `.dart_tool/package_config.json`. `rootUri` is a `file:` URI or a
 * reference relative to the config file itself. Null when the file doesn't exist.
 */
export async function readPackageConfig(path: string): Promise<Map<string, string> | null> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  let packages: unknown;
  try {
    packages = (JSON.parse(text) as { packages?: unknown }).packages;
  } catch {
    throw new CoreError('unsupported-project', `${path} isn't valid JSON.`, PUB_GET_FIX);
  }
  const base = pathToFileURL(path);
  const dirs = new Map<string, string>();
  for (const p of Array.isArray(packages) ? packages : []) {
    const name = str(obj(p).name);
    const rootUri = str(obj(p).rootUri);
    if (!name || !rootUri) continue;
    try {
      dirs.set(name, fileURLToPath(new URL(rootUri, base)));
    } catch {
      // Not a file location (another scheme): leave it out; the package reports as not found.
    }
  }
  return dirs;
}

/** Package name → locked version, from pubspec.lock (empty when there is none). */
export async function readLock(path: string): Promise<Map<string, string>> {
  const locked = new Map<string, string>();
  for (const [name, entry] of Object.entries(obj(obj(await readYamlFile(path)).packages))) {
    const version = str(obj(entry).version);
    if (version) locked.set(name, version);
  }
  return locked;
}

const DEPENDENCY_SECTIONS = ['dependencies', 'dev_dependencies', 'dependency_overrides'];

/**
 * pubspec text for the temp copy: relative `path:` dependencies made absolute (they're relative to
 * the project) and the `flutter:` section dropped. Resolution doesn't need it, and without it
 * `flutter pub get` doesn't try to generate code (`generate: true`) from files the copy lacks.
 */
export function pubspecForTempCopy(text: string, projectDir: string): string {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) {
    throw new CoreError(
      'unsupported-project',
      `pubspec.yaml isn't valid YAML: ${doc.errors[0]!.message.split('\n')[0]}`,
      'Fix the YAML syntax (flutter pub get shows the same error), then run the command again.',
    );
  }
  doc.delete('flutter');
  for (const section of DEPENDENCY_SECTIONS) {
    const deps = doc.get(section);
    if (!isMap(deps)) continue;
    for (const pair of deps.items) {
      if (!isMap(pair.value)) continue;
      const path = pair.value.get('path');
      if (typeof path === 'string') pair.value.set('path', resolve(projectDir, path));
    }
  }
  return doc.toString();
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Spec › scan: "Run flutter pub get in a temp copy if .dart_tool/package_config.json is missing".
 * Only pubspec.yaml, pubspec_overrides.yaml and pubspec.lock are copied; the real project is never
 * written to. The copy is deleted afterwards.
 */
async function pubGetInTempCopy(projectDir: string, run: Runner): Promise<Resolution> {
  const temp = await mkdtemp(join(tmpdir(), 'tapframe-pub-'));
  try {
    for (const file of ['pubspec.yaml', 'pubspec_overrides.yaml']) {
      const text = await readOptional(join(projectDir, file));
      if (text !== null) await writeFile(join(temp, file), pubspecForTempCopy(text, projectDir));
    }
    const lock = await readOptional(join(projectDir, 'pubspec.lock'));
    if (lock !== null) await writeFile(join(temp, 'pubspec.lock'), lock);

    const r = await run('flutter', PUB_GET_ARGS, temp).catch((error: unknown) => ({
      exitCode: 1,
      stdout: '',
      stderr: String(error),
    }));
    const dirs = r.exitCode === 0 ? await readPackageConfig(join(temp, PACKAGE_CONFIG)) : null;
    if (!dirs) {
      throw new CoreError(
        'toolchain-missing',
        "flutter pub get failed, so the app's packages couldn't be checked.",
        PUB_GET_FIX,
        lastLines(`${r.stdout}\n${r.stderr}`.trim()),
      );
    }
    return { dirs, locked: await readLock(join(temp, 'pubspec.lock')) };
  } finally {
    // Retries: on Windows a file can be briefly locked right after flutter exits.
    await rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
