import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Config } from '@tapframe/schema';
import { z } from 'zod';
import { CoreError } from './errors.js';

export const CONFIG_FILE = 'tapframe.config.json';

/** Printed by the CLI when `found` is false (M1.1-d). */
export const CONFIG_DEFAULTS_NOTICE =
  'No tapframe.config.json found, using defaults. Run `tapframe init` to customize.';

export type LoadedConfig = {
  config: Config;
  path: string;
  /** False when the project has no config file; `config` then holds the defaults. */
  found: boolean;
  /** Unknown keys, one line each. They don't stop the build. */
  warnings: string[];
};

/** Loads `tapframe.config.json` from the project root. A missing file gives the defaults. */
export async function loadConfig(projectDir: string): Promise<LoadedConfig> {
  const path = join(projectDir, CONFIG_FILE);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { config: Config.parse({}), path, found: false, warnings: [] };
    }
    throw error;
  }
  return { ...parseConfig(text), path, found: true };
}

/**
 * Parses config file text. Invalid fields throw, listed by path with a fix. Unknown keys
 * (the schema drops them) come back as warnings, with a suggestion when a known key is close.
 */
export function parseConfig(text: string): { config: Config; warnings: string[] } {
  let value: unknown;
  try {
    // Strip a UTF-8 BOM, which some Windows editors add.
    value = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (error) {
    throw new CoreError(
      'invalid-config',
      `${CONFIG_FILE} isn't valid JSON: ${(error as Error).message}`,
      `Fix the JSON syntax in ${CONFIG_FILE}, or delete it and run tapframe init.`,
    );
  }
  const result = Config.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map(
      (issue) => `${formatPath(issue.path) || '(root)'}: ${issue.message}`,
    );
    throw new CoreError(
      'invalid-config',
      `${CONFIG_FILE} has ${details.length === 1 ? 'an invalid field' : `${details.length} invalid fields`}.`,
      `Correct the field${details.length === 1 ? '' : 's'} listed above in ${CONFIG_FILE}, then run the command again.`,
      details,
    );
  }
  const warnings: string[] = [];
  findUnknownKeys(value, Config, [], warnings);
  return { config: result.data, warnings };
}

/** `['seed', 'liveHosts', 0]` → `seed.liveHosts[0]` */
function formatPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const key of path) {
    if (typeof key === 'number') out += `[${key}]`;
    else out += (out ? '.' : '') + String(key);
  }
  return out;
}

function findUnknownKeys(value: unknown, schema: z.ZodType, path: string[], out: string[]): void {
  if (!isPlainObject(value)) return;
  const inner = unwrap(schema);
  if (inner instanceof z.ZodObject) {
    const known = Object.keys(inner.shape);
    for (const [key, child] of Object.entries(value)) {
      const field = (inner.shape as Record<string, z.ZodType>)[key];
      if (field) {
        findUnknownKeys(child, field, [...path, key], out);
        continue;
      }
      const name = [...path, key].join('.');
      const close = closestKey(key, known);
      out.push(
        close
          ? `Unknown key '${name}' in ${CONFIG_FILE}, did you mean '${[...path, close].join('.')}'?`
          : `Unknown key '${name}' in ${CONFIG_FILE}; it is ignored.`,
      );
    }
  } else if (inner instanceof z.ZodRecord) {
    // e.g. shims: each value is an object with known keys.
    for (const [key, child] of Object.entries(value)) {
      findUnknownKeys(child, inner.valueType as z.ZodType, [...path, key], out);
    }
  }
}

function unwrap(schema: z.ZodType): z.ZodType {
  let s = schema;
  while (s instanceof z.ZodOptional || s instanceof z.ZodDefault || s instanceof z.ZodPrefault) {
    s = s.unwrap() as z.ZodType;
  }
  return s;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Nearest known key by edit distance (a swap of two letters counts as one edit), if close enough. */
function closestKey(key: string, known: string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const candidate of known) {
    const d = editDistance(key.toLowerCase(), candidate.toLowerCase());
    if (d < bestDistance) [best, bestDistance] = [candidate, d];
  }
  return bestDistance <= 2 && bestDistance < key.length / 2 ? best : undefined;
}

/** Optimal string alignment distance: insert, delete, substitute, swap adjacent. */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]!;
}
