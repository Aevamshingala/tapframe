// `tapframe init` (spec › CLI package › Commands): detect the framework, write
// tapframe.config.json, add the build folders to .gitignore. Never overwrites a config
// without --force.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONFIG_FILE, parseConfig } from '@tapframe/core';
import { DEFAULT_DEVICE } from '@tapframe/devices';
import { CliError, EXIT } from '../errors.js';
import { addGitignoreEntries } from '../gitignore.js';
import type { Look } from '../args.js';
import type { Logger } from '../logger.js';

/** An adapter's `detect()`, asked in order expo, react-native, flutter (adapters from M1.8). */
export type Detector = {
  id: 'expo' | 'react-native' | 'flutter';
  detect(dir: string): Promise<boolean>;
};

export type InitOptions = {
  projectDir: string;
  force?: boolean;
  device?: string;
  look?: Look;
  detectors?: readonly Detector[];
};

export type InitResult = {
  framework?: Detector['id'];
  configPath: string;
  gitignoreAdded: string[];
};

/** The config `init` writes: the fields a developer usually changes, at their defaults. */
export function initialConfig(opts: { device?: string; look?: Look }): Record<string, unknown> {
  return { device: opts.device ?? DEFAULT_DEVICE, look: opts.look ?? 'android', startPath: '/' };
}

export async function runInit(opts: InitOptions, log: Logger): Promise<InitResult> {
  const { projectDir } = opts;
  let framework: Detector['id'] | undefined;
  for (const d of opts.detectors ?? []) {
    if (await d.detect(projectDir)) {
      framework = d.id;
      break;
    }
  }

  const configPath = join(projectDir, CONFIG_FILE);
  const text = `${JSON.stringify(initialConfig(opts), null, 2)}\n`;
  parseConfig(text); // what we write must load
  try {
    // 'wx' fails if the file exists, so a config is never replaced by accident.
    await writeFile(configPath, text, { flag: opts.force ? 'w' : 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new CliError(
      EXIT.invalid,
      `${CONFIG_FILE} already exists, so it was left as it is.`,
      'Edit it by hand, or run tapframe init --force to replace it with the defaults.',
    );
  }

  const gitignorePath = join(projectDir, '.gitignore');
  let gitignore = '';
  try {
    gitignore = await readFile(gitignorePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const updated = addGitignoreEntries(gitignore);
  if (updated.added.length > 0) await writeFile(gitignorePath, updated.text);

  if (framework) log.info(`Detected ${FRAMEWORK_NAMES[framework]} project.`);
  else if ((opts.detectors ?? []).length === 0)
    log.warn(
      `Framework detection isn't available yet, so the project type wasn't checked. ${CONFIG_FILE} was written anyway.`,
    );
  else
    log.warn(
      `No Expo, React Native or Flutter project found in ${projectDir}. The config was written anyway; run tapframe init in your app's root folder if this isn't it.`,
    );
  log.success(`${opts.force ? 'Replaced' : 'Wrote'} ${CONFIG_FILE}.`);
  if (updated.added.length > 0) log.success(`Added ${updated.added.join(' and ')} to .gitignore.`);
  return { ...(framework ? { framework } : {}), configPath, gitignoreAdded: updated.added };
}

/** With the article, for "Detected an Expo project." */
const FRAMEWORK_NAMES: Record<Detector['id'], string> = {
  expo: 'an Expo',
  'react-native': 'a React Native',
  flutter: 'a Flutter',
};
