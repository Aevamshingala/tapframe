// Config loading for commands that read tapframe.config.json (doctor, build, preview from
// M1.8 on): the defaults notice when there is no file, and one warning per unknown key (M1.1-d).
import { CONFIG_DEFAULTS_NOTICE, loadConfig, type LoadedConfig } from '@tapframe/core';
import type { Logger } from './logger.js';

export async function loadProjectConfig(projectDir: string, log: Logger): Promise<LoadedConfig> {
  const loaded = await loadConfig(projectDir);
  if (!loaded.found) log.info(CONFIG_DEFAULTS_NOTICE);
  for (const warning of loaded.warnings) log.warn(warning);
  return loaded;
}
