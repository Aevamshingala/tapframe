// The Expo E2E server (spec › End-to-end setup): builds fixtures/expo-basic with this CLI, then
// serves the file with `tapframe preview --no-open --file` (playground :4280, runtime :4281).
// TAPFRAME_FIXTURE_FILE=<path> skips the build and serves that file instead.
// TAPFRAME_FIXTURE=<folder under fixtures/> builds another app: the monorepo E2E (M3.3) uses
// `expo-monorepo/apps/demo`, whose dependencies are installed in `fixtures/expo-monorepo`.
/* global console */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';

const here = import.meta.dirname;
const cli = resolve(here, '../../dist/bin.js');
const fixtures = resolve(here, '../../../../fixtures');
const name = process.env.TAPFRAME_FIXTURE ?? 'expo-basic';
const fixture = resolve(fixtures, name);
const inFixtures = relative(fixtures, fixture);
if (inFixtures === '' || inFixtures.startsWith('..') || isAbsolute(inFixtures)) {
  console.error(`TAPFRAME_FIXTURE must be a folder under fixtures/, not "${name}".`);
  process.exit(1);
}
// The install root: the fixture itself, or the workspace folder it lives in.
const top = inFixtures.split(sep)[0];
const installRoot = join(fixtures, top);
const out = resolve(here, '../.out', top === 'expo-basic' ? 'expo' : top);

let file = process.env.TAPFRAME_FIXTURE_FILE;
if (!file) {
  if (!existsSync(join(installRoot, 'node_modules'))) {
    console.error(
      `${relative(resolve(fixtures, '..'), installRoot)} has no node_modules. Run \`npm ci\` in that folder first.`,
    );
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
    readdirSync(out).find((f) => f.endsWith('.tapframe')),
  );
}

const preview = spawn(process.execPath, [cli, 'preview', '--no-open', '--file', file], {
  stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => preview.kill(signal));
preview.on('exit', (code) => process.exit(code ?? 0));
