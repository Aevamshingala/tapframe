// The next-basic E2E servers (M3.4): writes public/demo.tapframe, runs `next build`, then starts
// the runtime (`tapframe serve-runtime`, :4291), the production server (`next start`, :4292) and,
// once both answer, the dev server (`next dev`, :4290). Playwright waits for the dev server, so
// everything is up when the tests start. All of them listen on loopback only, and the Next.js
// telemetry is off. Ports 4280-4284 belong to the other E2E suites.
// Run `pnpm build` at the repo root first (CLI, runtime, player, @tapframe/react, @tapframe/core).
/* global console, fetch, setTimeout */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';

const fixture = resolve(import.meta.dirname, '..');
const cli = resolve(fixture, '../../packages/cli/dist/bin.js');
const next = join(fixture, 'node_modules', 'next', 'dist', 'bin', 'next');
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };

for (const file of [cli, resolve(fixture, '../../packages/react/dist/index.js')])
  if (!existsSync(file)) {
    console.error(`${file} is missing. Run \`pnpm build\` at the repo root first.`);
    process.exit(1);
  }

const run = (args) => {
  const r = spawnSync(process.execPath, args, { cwd: fixture, env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run(['scripts/make-demo.mjs']);
run([next, 'build']);

const children = [];
const start = (args) => {
  const child = spawn(process.execPath, args, { cwd: fixture, env, stdio: 'inherit' });
  child.on('exit', (code) => {
    for (const c of children) if (c !== child) c.kill();
    process.exit(code ?? 1);
  });
  children.push(child);
};
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    for (const c of children) c.kill(signal);
  });

start([cli, 'serve-runtime', '--port', '4291']);
start([next, 'start', '--hostname', '127.0.0.1', '--port', '4292']);

const up = async (url) => {
  for (let i = 0; i < 600; i++) {
    const ok = await fetch(url).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`${url} did not answer within 60 s.`);
};
await Promise.all([up('http://localhost:4291/runtime.html'), up('http://127.0.0.1:4292/')]);
start([next, 'dev', '--hostname', '127.0.0.1', '--port', '4290']);
