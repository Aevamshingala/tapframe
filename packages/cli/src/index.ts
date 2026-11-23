// Programmatic entry (tests, and adapters wiring in from M1.8). The binary is ./bin.ts.
export { run, CLI_VERSION, type RunOptions } from './cli.js';
export { CliError, EXIT, toCliError, type ExitCode } from './errors.js';
export { createLogger, type Io, type Logger, type Spinner } from './logger.js';
export { loadProjectConfig } from './config.js';
export { runInit, initialConfig, type Detector, type InitOptions } from './commands/init.js';
