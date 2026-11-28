// @tapframe/adapter-flutter (spec › Flutter adapter): detect, checkToolchain, readAppInfo and scan
// (M2.2). build arrives with M2.3.
import type { Adapter } from '@tapframe/core';
import { readAppInfo } from './app-info.js';
import { detectProject } from './detect.js';
import { scan } from './scan.js';
import { checkToolchain } from './toolchain.js';

export { applicationIdFrom, GRADLE_FILES, readAppInfo, type AppInfo } from './app-info.js';
export { detectProject } from './detect.js';
export { readPubspec, readYamlFile } from './pubspec.js';
export { REGISTRY, type RegistryEntry } from './registry.js';
export { lastLines, runProcess, RUN_TIMEOUT_MS, type Runner, type RunResult } from './run.js';
export {
  PACKAGE_CONFIG,
  PUB_GET_ARGS,
  pubspecForTempCopy,
  readLock,
  readPackageConfig,
  resolvePackages,
  scan,
  type Resolution,
  type ScanDeps,
} from './scan.js';
export {
  checkToolchain,
  FLUTTER_NOT_FOUND,
  MIN_FLUTTER,
  parseVersionOutput,
  readFlutterVersion,
  VERSION_ARGS,
  type FlutterVersion,
  type ToolchainDeps,
} from './toolchain.js';
export { atLeast, majorLabel, parseVersion, type Version } from './versions.js';

/** The adapter without `build` (M2.3), for commands that don't build (doctor). */
export const flutterAdapter: Omit<Adapter, 'build' | 'id'> = {
  detect: (dir) => detectProject(dir),
  checkToolchain: (dir) => checkToolchain(dir),
  readAppInfo: (dir) => readAppInfo(dir),
  scan: (dir, config) => scan(dir, config),
};
