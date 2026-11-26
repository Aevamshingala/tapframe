// Spec › Expo / React Native adapter › readAppInfo: from the resolved public Expo config.
import { CoreError } from '@tapframe/core';
import { lastLines, runProcess, type Runner } from './run.js';

export type AppInfo = { name: string; id: string; version: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : undefined);

/** `name`, `version`, and `android.package` or `ios.bundleIdentifier` or `slug` as the id. */
export function appInfoFromConfig(config: unknown): AppInfo | null {
  const c = obj(config);
  const name = str(c.name);
  const id = str(obj(c.android).package) ?? str(obj(c.ios).bundleIdentifier) ?? str(c.slug);
  if (!name || !id) return null;
  return { name, id, version: str(c.version) ?? '1.0.0' };
}

/** The resolved public Expo config (`npx expo config --json --type public`) of the project in `dir`. */
export async function readExpoConfig(dir: string, run: Runner = runProcess): Promise<unknown> {
  const r = await run('npx', ['expo', 'config', '--json', '--type', 'public'], dir);
  if (r.exitCode !== 0) {
    throw new CoreError(
      'toolchain-missing',
      "The project's Expo config couldn't be read (npx expo config failed).",
      "Install the project's dependencies (npm install) and check that npx expo config works in the project.",
      lastLines(r.stderr || r.stdout),
    );
  }
  try {
    // Expo can print notices before the JSON; it starts at the first '{'.
    return JSON.parse(r.stdout.slice(Math.max(0, r.stdout.indexOf('{'))));
  } catch {
    throw new CoreError(
      'toolchain-missing',
      "npx expo config didn't print a JSON config.",
      'Run npx expo config --json --type public in the project and fix the errors it shows.',
      lastLines(r.stdout),
    );
  }
}

export async function readAppInfo(projectDir: string, run: Runner = runProcess): Promise<AppInfo> {
  const info = appInfoFromConfig(await readExpoConfig(projectDir, run));
  if (!info) {
    throw new CoreError(
      'unsupported-project',
      'The Expo config has no app name, or no id (android.package, ios.bundleIdentifier or slug).',
      'Set "name" and "slug" in app.json (or app.config.js), or set name and id in tapframe.config.json.',
    );
  }
  return info;
}
