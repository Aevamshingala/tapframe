// Spec › Expo / React Native adapter › checkToolchain (S1-node, S1-runtime). Read only: it never
// installs anything into the project.
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { satisfies, validRange } from 'semver';
import { resolveFromProject } from './project.js';
import { runProcess, type Runner } from './run.js';

export const DEFAULT_NODE_RANGE = '>=20';
export const WEB_PACKAGES = ['react-dom', 'react-native-web', '@expo/metro-runtime'] as const;
export const WEB_PACKAGES_FIX = `Run: npx expo install ${WEB_PACKAGES.join(' ')}`;
/**
 * Indirect dependencies of `expo` (S1-runtime): with pnpm's isolated layout they resolve only from
 * the installed expo package, not from the project, and that's where Metro finds them (M3.3).
 */
export const FROM_EXPO_PACKAGES: ReadonlySet<string> = new Set(['@expo/metro-runtime']);

export type ToolchainResult = { ok: boolean; message?: string };

export type ToolchainDeps = {
  nodeVersion?: string;
  run?: Runner;
};

/** `engines.node` of the project's installed expo, or `>=20` when it has none (or no expo). */
export async function expoNodeRange(projectDir: string): Promise<string> {
  const path = resolveFromProject(projectDir, 'expo');
  if (!path) return DEFAULT_NODE_RANGE;
  try {
    const pkg = JSON.parse(await readFile(path, 'utf8')) as { engines?: { node?: unknown } };
    const range = pkg.engines?.node;
    return typeof range === 'string' && validRange(range) ? range : DEFAULT_NODE_RANGE;
  } catch {
    return DEFAULT_NODE_RANGE;
  }
}

export async function checkToolchain(
  projectDir: string,
  deps: ToolchainDeps = {},
): Promise<ToolchainResult> {
  const node = (deps.nodeVersion ?? process.version).replace(/^v/, '');
  const range = await expoNodeRange(projectDir);
  if (!satisfies(node, range)) {
    return {
      ok: false,
      message: `Expo needs Node ${range}; you have ${node}. Install a matching Node version and run tapframe build again.`,
    };
  }

  const expo = await (deps.run ?? runProcess)('npx', ['expo', '--version'], projectDir).catch(
    () => ({ exitCode: 1, stdout: '', stderr: '' }),
  );
  if (expo.exitCode !== 0) {
    return {
      ok: false,
      message:
        "The project's Expo CLI didn't run (npx expo --version failed). Install the project's dependencies (npm install), then run the command again.",
    };
  }

  const expoPkg = resolveFromProject(projectDir, 'expo');
  const missing = WEB_PACKAGES.filter(
    (p) =>
      resolveFromProject(projectDir, p) === null &&
      !(FROM_EXPO_PACKAGES.has(p) && expoPkg && resolveFromProject(dirname(expoPkg), p)),
  );
  if (missing.length > 0) {
    return {
      ok: false,
      message: `Missing for the web build: ${missing.join(', ')}. ${WEB_PACKAGES_FIX}`,
    };
  }
  return { ok: true };
}
