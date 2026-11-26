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
export { SHIMS_DIR } from './assets.js';
export { runInit, initialConfig, type Detector, type InitOptions } from './commands/init.js';
