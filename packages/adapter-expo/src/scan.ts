// Spec › Expo / React Native adapter › scan: one report per entry in `dependencies`.
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ModuleReport } from '@tapframe/core';
import type { Config } from '@tapframe/schema';
import { findInstalledPackage, findWorkspace, type Workspace } from './monorepo.js';
import { dependencyNames, readPackageJson } from './project.js';
import { NOOP_SHIM, REGISTRY } from './registry.js';
import WEB_ALLOWLIST from './web-allowlist.json' with { type: 'json' };

/** Limits for the `*.web.js` / `*.web.ts` search inside one package. */
export const WEB_FILE_SEARCH = { maxDepth: 8, maxEntries: 20_000 } as const;
const WEB_FILE = /\.web\.(js|ts)$/;

const NOOP_FIX = (name: string) =>
  `Add "shims": { "${name}": { "mode": "noop" } } to tapframe.config.json to replace it with a no-op in the demo, or remove it from the app.`;

export function isAllowlisted(name: string, allowlist: readonly string[] = WEB_ALLOWLIST): boolean {
  return allowlist.some((entry) =>
    entry.endsWith('/*') ? name.startsWith(entry.slice(0, -1)) : entry === name,
  );
}

export async function scan(projectDir: string, config?: Config): Promise<ModuleReport[]> {
  const names = dependencyNames(await readPackageJson(projectDir));
  const workspace = names.length > 0 ? await findWorkspace(projectDir) : null;
  const reports: ModuleReport[] = [];
  for (const name of names) reports.push(await scanOne(projectDir, name, workspace, config));
  return reports;
}

/**
 * The framework itself: what the web build runs on (Metro aliases react-native to
 * react-native-web), not modules to shim. Without this, react-native's android/ios folders would
 * make it blocking in every project (M1.8-a).
 */
export const FRAMEWORK_PACKAGES: ReadonlySet<string> = new Set([
  'react',
  'react-dom',
  'react-native',
  'react-native-web',
  'expo',
  '@expo/metro-runtime',
]);

/** The note for a dependency that isn't installed; inside a workspace, install at its root. */
export function notInstalledNote(workspace: Workspace | null): string {
  return workspace
    ? `Not installed in node_modules. Run ${workspace.manager} install in the workspace root (${workspace.root}), then run tapframe doctor again.`
    : 'Not installed in node_modules. Run npm install (or your package manager) in the project, then run tapframe doctor again.';
}

async function scanOne(
  projectDir: string,
  name: string,
  workspace: Workspace | null,
  config?: Config,
): Promise<ModuleReport> {
  if (FRAMEWORK_PACKAGES.has(name)) return { name, status: 'ignored', note: 'framework package' };
  // 1. Shim registry; `mode: "noop"` in the config swaps in the generic no-op shim instead
  // (e.g. for a registry package whose shim isn't built yet, M1.10-c).
  const shim = REGISTRY[name];
  if (shim) {
    return config?.shims[name]?.mode === 'noop'
      ? { name, status: 'shimmed', shim: NOOP_SHIM, note: 'no-op (tapframe.config.json)' }
      : { name, status: 'shimmed', shim };
  }
  // 2. Web allowlist.
  if (isAllowlisted(name)) return { name, status: 'web' };

  // Looked up like Node does, up to the workspace root (hoisted packages, pnpm links; M3.3).
  const dir = await findInstalledPackage(projectDir, name, workspace);
  if (!dir) return { name, status: 'blocking', note: notInstalledNote(workspace) };
  const moduleConfig = await readExpoModuleConfig(dir);
  // 3. Web files, or an Expo module that lists web.
  if (moduleConfig?.web === true)
    return { name, status: 'web', note: 'expo-module.config.json lists web' };
  if (await hasWebFile(dir)) return { name, status: 'web', note: 'has .web files' };
  // 4. Native code without web support.
  const native = (await isDir(join(dir, 'android'))) || (await isDir(join(dir, 'ios')));
  if (native || moduleConfig) {
    if (config?.shims[name]?.mode === 'noop') {
      return { name, status: 'shimmed', shim: NOOP_SHIM, note: 'no-op (tapframe.config.json)' };
    }
    const why = native ? 'has native android/ios code' : 'is an Expo module without web support';
    return { name, status: 'blocking', note: `It ${why} and no shim. ${NOOP_FIX(name)}` };
  }
  // 5. Pure JS.
  return { name, status: 'web' };
}

async function isDir(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** `{ web }` from expo-module.config.json, or null when the package has none (or it's unreadable). */
async function readExpoModuleConfig(dir: string): Promise<{ web: boolean } | null> {
  let text: string;
  try {
    text = await readFile(join(dir, 'expo-module.config.json'), 'utf8');
  } catch {
    return null;
  }
  try {
    const value = JSON.parse(text) as { platforms?: unknown };
    return { web: Array.isArray(value.platforms) && value.platforms.includes('web') };
  } catch {
    return { web: false }; // present but unreadable: treat as an Expo module without web
  }
}

/** A `*.web.js` or `*.web.ts` file anywhere in the package, outside nested node_modules. */
async function hasWebFile(root: string): Promise<boolean> {
  let seen = 0;
  const walk = async (dir: string, depth: number): Promise<boolean> => {
    if (depth > WEB_FILE_SEARCH.maxDepth) return false;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of entries) {
      if (++seen > WEB_FILE_SEARCH.maxEntries) return false;
      if (e.isFile() && WEB_FILE.test(e.name)) return true;
    }
    for (const e of entries) {
      // Symlinks aren't followed (isDirectory() is false for them).
      if (
        e.isDirectory() &&
        e.name !== 'node_modules' &&
        (await walk(join(dir, e.name), depth + 1))
      )
        return true;
    }
    return false;
  };
  return walk(root, 0);
}
