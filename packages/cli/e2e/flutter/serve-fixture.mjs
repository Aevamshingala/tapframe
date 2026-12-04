// The Flutter E2E server (spec › End-to-end setup): builds fixtures/flutter-basic with this CLI
// (the Flutter on PATH, which must be 3.50.1 for the fixture's shims), then serves the file with
// `tapframe preview --no-open --file` (playground :4280, runtime :4281).
// TAPFRAME_FIXTURE_FILE=<path> skips the build and serves that file instead.
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';

const here = import.meta.dirname;
const cli = resolve(here, '../../dist/bin.js');
const fixture = resolve(here, '../../../../fixtures/flutter-basic');
const out = resolve(here, '../.out/flutter');

let file = process.env.TAPFRAME_FIXTURE_FILE;
if (!file) {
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
