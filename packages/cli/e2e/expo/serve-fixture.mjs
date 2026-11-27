// The Expo E2E server (spec › End-to-end setup): builds fixtures/expo-basic with this CLI, then
// serves the file with `tapframe preview --no-open --file` (playground :4280, runtime :4281).
// TAPFRAME_FIXTURE_FILE=<path> skips the build and serves that file instead.
/* global console */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';

const here = import.meta.dirname;
const cli = resolve(here, '../../dist/bin.js');
const fixture = resolve(here, '../../../../fixtures/expo-basic');
const out = resolve(here, '../.out/expo');

let file = process.env.TAPFRAME_FIXTURE_FILE;
if (!file) {
  if (!existsSync(join(fixture, 'node_modules'))) {
    console.error('fixtures/expo-basic has no node_modules. Run `npm ci` in that folder first.');
    process.exit(1);
  }
  rmSync(out, { recursive: true, force: true });
  const build = spawnSync(process.execPath, [cli, 'build', '--out', out], {
    cwd: fixture,
    stdio: 'inherit',
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
  file = join(
    out,
    readdirSync(out).find((name) => name.endsWith('.tapframe')),
  );
}

const preview = spawn(process.execPath, [cli, 'preview', '--no-open', '--file', file], {
  stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => preview.kill(signal));
preview.on('exit', (code) => process.exit(code ?? 0));
