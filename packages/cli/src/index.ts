// Programmatic entry (tests, and adapters wiring in). The binary is ./bin.ts.
export { run, CLI_VERSION, type RunOptions } from './cli.js';
export { CliError, EXIT, toCliError, type ExitCode } from './errors.js';
export { createLogger, type Io, type Logger, type Spinner } from './logger.js';
export { loadProjectConfig } from './config.js';
export {
  buildManifest,
  buildProject,
  collectSeeds,
  expoBuildAdapter,
  newBuildId,
  outputFileName,
  projectPath,
  runBuild,
  type BuildAdapter,
  type BuildOptions,
  type BuildResult,
} from './commands/build.js';
export { PLAYGROUND_DIR, RUNTIME_DIR, SHIMS_DIR } from './assets.js';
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
