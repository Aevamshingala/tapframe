// @tapframe/adapter-flutter (spec › Flutter adapter): detect, checkToolchain, readAppInfo and scan
// (M2.2) and build (M2.3).
import type { Adapter } from '@tapframe/core';
import { readAppInfo } from './app-info.js';
import { build, type BuildDeps } from './build.js';
import { detectProject } from './detect.js';
import { devServerCommand } from './dev-server.js';
import { scan } from './scan.js';
import { checkToolchain } from './toolchain.js';

export {
  absolutizeOutsidePaths,
  addRobotoFont,
  addShimOverrides,
  BASE_HREF,
  build,
  ESSENTIAL_FLAGS,
  missingFlagsError,
  WASM_FLAG,
  type BuildFlag,
  buildWebArgs,
  copyShims,
  shimFloors,
  type Toolchain,
  declaresRoboto,
  DEFAULT_STATUS_BAR,
  FONT_DIR,
  HELP_ARGS,
  needsRoboto,
  OPTIONAL_FLAGS,
  parseHelpFlags,
  prepareWorkspace,
  removeServiceWorker,
  ROBOTO_BUNDLED_SINCE,
  ROBOTO_FILE,
  ROBOTO_LICENSE_FILES,
  stripServiceWorkerSettings,
  WEB_DIR,
  WORKSPACE_SHIMS,
  type BuildDeps,
} from './build.js';
export { applicationIdFrom, GRADLE_FILES, readAppInfo, type AppInfo } from './app-info.js';
export { detectProject } from './detect.js';
export { devServerCommand } from './dev-server.js';
export { readPubspec, readYamlFile } from './pubspec.js';
export { REGISTRY, requirementNote, type RegistryEntry, type ShimRequirement } from './registry.js';
export {
  lastLines,
  runProcess,
  RUN_TIMEOUT_MS,
  type Runner,
  type RunOptions,
  type RunResult,
} from './run.js';
export {
  OWN_OVERRIDE_NOTE,
  PACKAGE_CONFIG,
  PUB_GET_ARGS,
  pubspecForTempCopy,
  readLock,
  readPackageConfig,
  resolvePackages,
  scan,
  scanProject,
  userOverrides,
  type Resolution,
  type ScanDeps,
  type ScannedModule,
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

/** The adapter without `build`, for commands that don't build (doctor). */
export const flutterAdapter: Omit<Adapter, 'build' | 'id'> = {
  detect: (dir) => detectProject(dir),
  checkToolchain: (dir) => checkToolchain(dir),
  readAppInfo: (dir) => readAppInfo(dir),
  scan: (dir, config) => scan(dir, config),
  devServer: (_dir, { port }) => devServerCommand(port),
};

/** The full adapter. `deps` holds the CLI's `assets/dart-shims/` and fonts folders. */
export function createFlutterAdapter(deps: BuildDeps): Adapter {
  return { id: 'flutter', ...flutterAdapter, build: (ctx) => build(ctx, deps) };
}
