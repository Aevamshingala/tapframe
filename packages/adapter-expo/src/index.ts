// @tapframe/adapter-expo (spec › Expo / React Native adapter): detect, checkToolchain, readAppInfo,
// scan (M1.8), build (M1.10) and monorepo support (M3.3).
import type { Adapter } from '@tapframe/core';
import { readAppInfo } from './app-info.js';
import { build, type BuildDeps } from './build.js';
import { detectProject } from './detect.js';
import { devServerCommand } from './dev-server.js';
import { scan } from './scan.js';
import { checkToolchain } from './toolchain.js';

export { appInfoFromConfig, readAppInfo, readExpoConfig, type AppInfo } from './app-info.js';
export {
  build,
  DEFAULT_STATUS_BAR,
  EXPORT_ARGS,
  EXPORT_ENV,
  OUT_DIR,
  runExport,
  statusBarFrom,
  urlsOutsideBase,
  verifyOutput,
  type BuildDeps,
  type ExportRunner,
} from './build.js';
export {
  appConfigWrapperSource,
  BASE_URL,
  buildShimMap,
  metroConfigSource,
  patchAppJson,
  WEB_OUTPUT,
  writeConfigOverride,
  writeMetroOverride,
  writeShimMap,
} from './wrappers.js';
export { assertExpoInstalled, BARE_RN_WITHOUT_EXPO, detectProject } from './detect.js';
export { DEV_SERVER_ENV, devServerCommand } from './dev-server.js';
export {
  findInstalledPackage,
  findWorkspace,
  matchesWorkspace,
  MEMBER_SEARCH,
  monorepoPaths,
  packageJsonPatterns,
  pnpmWorkspacePatterns,
  resolutionDirs,
  workspaceMembers,
  type MonorepoPaths,
  type PackageManager,
  type Workspace,
} from './monorepo.js';
export { NOOP_SHIM, REGISTRY } from './registry.js';
export {
  FRAMEWORK_PACKAGES,
  isAllowlisted,
  notInstalledNote,
  scan,
  WEB_FILE_SEARCH,
} from './scan.js';
export {
  checkToolchain,
  DEFAULT_NODE_RANGE,
  expoNodeRange,
  FROM_EXPO_PACKAGES,
  WEB_PACKAGES,
  WEB_PACKAGES_FIX,
  type ToolchainDeps,
} from './toolchain.js';
export { lastLines, runProcess, type Runner, type RunResult } from './run.js';

/** The adapter without `build`, for commands that don't build (doctor). */
export const expoAdapter: Omit<Adapter, 'build' | 'id'> = {
  detect: async (dir) => (await detectProject(dir)) !== false,
  checkToolchain: (dir) => checkToolchain(dir),
  readAppInfo: (dir) => readAppInfo(dir),
  scan,
  devServer: (_dir, { port }) => devServerCommand(port),
};

/** The full adapter. `deps.shimsDir` is the CLI's `assets/rn-shims/`. */
export function createExpoAdapter(deps: BuildDeps): Adapter {
  return { id: 'expo', ...expoAdapter, build: (ctx) => build(ctx, deps) };
}

/** For `tapframe init`, asked in order: expo, then react-native (spec › Commands). */
export const detectors = [
  { id: 'expo', detect: async (dir: string) => (await detectProject(dir)) === 'expo' },
  {
    id: 'react-native',
    detect: async (dir: string) => (await detectProject(dir)) === 'react-native',
  },
] as const;
