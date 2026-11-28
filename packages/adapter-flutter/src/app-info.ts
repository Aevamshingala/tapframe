// Spec › Flutter adapter › readAppInfo: name and version from pubspec.yaml; id from the Android
// applicationId when there is one, else the package name.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CoreError } from '@tapframe/core';
import { readPubspec, str } from './pubspec.js';

export type AppInfo = { name: string; id: string; version: string };

/** Same rule as the manifest's `id`. */
const VALID_ID = /^[a-z0-9_.-]+$/i;
export const GRADLE_FILES = ['android/app/build.gradle.kts', 'android/app/build.gradle'] as const;

/**
 * The first literal `applicationId` in a Gradle file (Groovy `applicationId "x"` or Kotlin
 * `applicationId = "x"`), ignoring comments. Values built from variables or `${...}` are skipped.
 */
export function applicationIdFrom(gradle: string): string | undefined {
  const code = gradle.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const m = /\bapplicationId\s*(?:=\s*)?(["'])([^"'$\s]+)\1/.exec(code);
  return m && VALID_ID.test(m[2]!) ? m[2] : undefined;
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

export async function readAppInfo(projectDir: string): Promise<AppInfo> {
  const pubspec = await readPubspec(projectDir);
  const name = str(pubspec?.name);
  if (!pubspec || !name) {
    throw new CoreError(
      'unsupported-project',
      pubspec ? 'pubspec.yaml has no name.' : `There is no pubspec.yaml in ${projectDir}.`,
      'Run the command in the Flutter project folder, or set name and id in tapframe.config.json.',
    );
  }
  let id: string | undefined;
  for (const file of GRADLE_FILES) {
    const text = await readText(join(projectDir, file));
    if (text !== null && (id = applicationIdFrom(text))) break;
  }
  return { name, id: id ?? name, version: str(pubspec.version) ?? '1.0.0' };
}
