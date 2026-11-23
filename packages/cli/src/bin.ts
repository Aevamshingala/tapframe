#!/usr/bin/env node
// The `tapframe` binary.
import { run } from './cli.js';

const code = await run(process.argv.slice(2), {
  cwd: process.cwd(),
  stdout: process.stdout,
  stderr: process.stderr,
  env: process.env,
});
process.exitCode = code;
