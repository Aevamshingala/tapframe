import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Config } from '@tapframe/schema';
import { CoreError } from './errors.js';

export const CONFIG_FILE = 'tapframe.config.json';

export type LoadedConfig = {
  config: Config;
  path: string;
  /** False when the project has no config file; `config` then holds the defaults. */
  found: boolean;
};

/** Loads `tapframe.config.json` from the project root. A missing file gives the defaults. */
export async function loadConfig(projectDir: string): Promise<LoadedConfig> {
  const path = join(projectDir, CONFIG_FILE);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { config: Config.parse({}), path, found: false };
    }
    throw error;
  }
  return { config: parseConfig(text), path, found: true };
}

/** Parses config file text. Errors list each invalid field by path, with a fix. */
export function parseConfig(text: string): Config {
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
  return result.data;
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
