// Builds the two sample apps with the local Tapframe CLI and puts what the acceptance page needs in
// examples/acceptance/dist/: expo-sample.tapframe, flutter-sample.tapframe and a copy of the
// player (packages/player/dist/player.js).
//
//   node examples/acceptance/build.mjs                  # both samples
//   node examples/acceptance/build.mjs flutter-sample   # just one
//
// Same as running `tapframe build` in each sample folder and copying the file over. Needs the
// monorepo built (`pnpm install && pnpm build` at the root), `npm ci` done in examples/expo-sample,
// and Flutter 3.50.1 on PATH for the Flutter sample.
/* global console */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';

const here = import.meta.dirname;
const repo = resolve(here, '../..');
const cli = join(repo, 'packages/cli/dist/bin.js');
const player = join(repo, 'packages/player/dist/player.js');
const dist = join(here, 'dist');

const SAMPLES = {
  'expo-sample': {
    dir: join(repo, 'examples/expo-sample'),
    ready: (dir) =>
      existsSync(join(dir, 'node_modules')) ||
      'examples/expo-sample has no node_modules. Run `npm ci` in that folder first.',
  },
  'flutter-sample': {
    dir: join(repo, 'examples/flutter-sample'),
    // `tapframe build` runs `flutter pub get` itself and checks the Flutter version.
    ready: () => true,
  },
};

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

if (!existsSync(cli) || !existsSync(player)) {
  fail('The CLI or the player isn’t built. Run `pnpm install` and `pnpm build` at the repo root.');
}

const names = process.argv.slice(2);
for (const name of names) if (!(name in SAMPLES)) fail(`Unknown sample "${name}".`);
const chosen = names.length > 0 ? names : Object.keys(SAMPLES);

mkdirSync(dist, { recursive: true });
copyFileSync(player, join(dist, 'player.js'));

for (const name of chosen) {
  const { dir, ready } = SAMPLES[name];
  const ok = ready(dir);
  if (ok !== true) fail(ok);
  console.log(`\n→ Building ${name} (tapframe build in ${dir})`);
  const out = mkdtempSync(join(tmpdir(), `tapframe-${name}-`));
  try {
    const r = spawnSync(process.execPath, [cli, 'build', '--out', out], {
      cwd: dir,
      stdio: 'inherit',
    });
    if (r.status !== 0) fail(`tapframe build failed for ${name} (exit ${r.status ?? 'signal'}).`);
    const file = readdirSync(out).find((f) => f.endsWith('.tapframe'));
    if (!file) fail(`tapframe build wrote no .tapframe file for ${name}.`);
    copyFileSync(join(out, file), join(dist, `${name}.tapframe`));
    console.log(`✔ ${join('examples/acceptance/dist', `${name}.tapframe`)}`);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

console.log(`
Next, in two terminals:
  tapframe serve-runtime                  # the runtime origin, http://localhost:4281
  node examples/acceptance/serve.mjs      # the page, http://localhost:5173
`);
