// Reading the developer's project (read only): package.json and installed packages.
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { CoreError } from '@tapframe/core';

export type PackageJson = {
  name?: unknown;
  version?: unknown;
  dependencies?: unknown;
  engines?: unknown;
};

/** The project's package.json, or null when there is none. Invalid JSON is an error. */
export async function readPackageJson(dir: string): Promise<PackageJson | null> {
  let text: string;
  try {
    text = await readFile(join(dir, 'package.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const value: unknown = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as PackageJson)
      : {};
  } catch (error) {
    throw new CoreError(
      'unsupported-project',
      `package.json in ${dir} isn't valid JSON: ${(error as Error).message}`,
      'Fix the JSON syntax in package.json, then run the command again.',
    );
  }
}

/** Names in `dependencies` (only string versions count). */
export function dependencyNames(pkg: PackageJson | null): string[] {
  const deps = pkg?.dependencies;
  if (typeof deps !== 'object' || deps === null || Array.isArray(deps)) return [];
  return Object.entries(deps)
    .filter(([, v]) => typeof v === 'string')
    .map(([k]) => k);
}

/**
 * Resolves `<pkg>/package.json` the way Node would from the project root (S1-runtime): finds
 * indirect dependencies too. Returns the real file path, or null. Only the project's own
 * node_modules chain counts: NODE_PATH and Node's global folders are skipped, because pnpm's bin
 * shims point NODE_PATH at tapframe's own store and would hide a missing package.
 */
export function resolveFromProject(projectDir: string, pkg: string): string | null {
  for (let dir = resolve(projectDir); ; dir = dirname(dir)) {
    const file = join(dir, 'node_modules', pkg, 'package.json');
    if (existsSync(file)) {
      try {
        return realpathSync(file);
      } catch {
        return null;
      }
    }
    if (dirname(dir) === dir) return null;
  }
}
