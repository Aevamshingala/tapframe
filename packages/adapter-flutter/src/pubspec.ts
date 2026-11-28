// Reading the developer's project (read only): pubspec.yaml, pubspec.lock and the packages' own
// pubspec.yaml files.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CoreError } from '@tapframe/core';
import { parse } from 'yaml';

export type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : {};
export const isObj = (v: unknown): boolean =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const str = (v: unknown) =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;

/**
 * A YAML file as plain data, or null when it doesn't exist. The failsafe schema keeps every scalar a
 * string, so `version: 1.10` stays "1.10" (not the number 1.1). Invalid YAML is an error.
 */
export async function readYamlFile(path: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    return parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, { schema: 'failsafe' });
  } catch (error) {
    throw new CoreError(
      'unsupported-project',
      `${path} isn't valid YAML: ${(error as Error).message.split('\n')[0]}`,
      'Fix the YAML syntax (flutter pub get shows the same error), then run the command again.',
    );
  }
}

/** The project's pubspec.yaml, or null when there is none. */
export async function readPubspec(dir: string): Promise<Obj | null> {
  const value = await readYamlFile(join(dir, 'pubspec.yaml'));
  return value === null ? null : obj(value);
}

/** Names under `dependencies` (direct dependencies, not dev_dependencies). */
export function dependencyEntries(pubspec: Obj | null): [string, unknown][] {
  return Object.entries(obj(pubspec?.dependencies));
}

/** A dependency from an SDK (`flutter: { sdk: flutter }`, `flutter_localizations`, ...). */
export function isSdkDependency(spec: unknown): boolean {
  return str(obj(spec).sdk) !== undefined;
}
