// @tapframe/adapter-expo (spec › Expo / React Native adapter). M1.8: detect, checkToolchain,
// readAppInfo and scan; build arrives in M1.10.
import type { Adapter } from '@tapframe/core';
import { readAppInfo } from './app-info.js';
import { detectProject } from './detect.js';
import { scan } from './scan.js';
import { checkToolchain } from './toolchain.js';

export { appInfoFromConfig, readAppInfo, type AppInfo } from './app-info.js';
export { assertExpoInstalled, BARE_RN_WITHOUT_EXPO, detectProject } from './detect.js';
export { NOOP_SHIM, REGISTRY } from './registry.js';
export { FRAMEWORK_PACKAGES, isAllowlisted, scan, WEB_FILE_SEARCH } from './scan.js';
export {
  checkToolchain,
  DEFAULT_NODE_RANGE,
  expoNodeRange,
  WEB_PACKAGES,
  WEB_PACKAGES_FIX,
  type ToolchainDeps,
} from './toolchain.js';
export { lastLines, runProcess, type Runner, type RunResult } from './run.js';

/** The adapter without `build` (M1.10). One adapter serves Expo and bare React Native. */
export const expoAdapter: Omit<Adapter, 'build' | 'id'> = {
  detect: async (dir) => (await detectProject(dir)) !== false,
  checkToolchain: (dir) => checkToolchain(dir),
  readAppInfo: (dir) => readAppInfo(dir),
  scan,
};

/** For `tapframe init`, asked in order: expo, then react-native (spec › Commands). */
export const detectors = [
  { id: 'expo', detect: async (dir: string) => (await detectProject(dir)) === 'expo' },
  {
    id: 'react-native',
    detect: async (dir: string) => (await detectProject(dir)) === 'react-native',
  },
] as const;
