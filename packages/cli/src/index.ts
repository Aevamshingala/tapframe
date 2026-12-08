// Programmatic entry (tests, and adapters wiring in). The binary is ./bin.ts.
export { run, CLI_VERSION, type RunOptions } from './cli.js';
export { CliError, EXIT, toCliError, type ExitCode } from './errors.js';
export { createLogger, type Io, type Logger, type Spinner } from './logger.js';
export { loadProjectConfig } from './config.js';
export {
  buildManifest,
  buildProject,
  collectSeeds,
  defaultBuildAdapters,
  detectFramework,
  expoBuildAdapter,
  flutterBuildAdapter,
  FRAMEWORK_NAMES,
  NO_PROJECT_FIX,
  newBuildId,
  outputFileName,
  projectPath,
  runBuild,
  type BuildAdapter,
  type BuildAdapters,
  type Framework,
  type BuildOptions,
  type BuildResult,
} from './commands/build.js';
export {
  DART_SHIMS_DIR,
  FLUTTER_FONTS_DIR,
  PLAYGROUND_DIR,
  RUNTIME_DIR,
  SHIMS_DIR,
} from './assets.js';
export {
  DEMO_PATH,
  PLAYGROUND_PORT,
  RUNTIME_PORT,
  runPreview,
  runServeRuntime,
  startPreview,
  type Preview,
  type PreviewOptions,
  type ServeDeps,
} from './commands/preview.js';
export {
  listen,
  parsePort,
  resolveUnder,
  runtimeHeaders,
  staticHandler,
  type RunningServer,
} from './serve.js';
export { runInit, initialConfig, type Detector, type InitOptions } from './commands/init.js';
export { RECORD_PORT, runRecord, type RecordDeps, type RecordOptions } from './commands/record.js';
export { DEFAULT_HAR_PATH } from './har-file.js';
export { parseHosts } from './har-record.js';
