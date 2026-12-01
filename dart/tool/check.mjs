// Runs `flutter pub get`, `flutter analyze` and `flutter test` on every Dart package under dart/
// (the bridge, each shim, tapframe_flutter) with one Flutter SDK, and prints a summary. A shim
// whose pubspec needs a newer Flutter or Dart than the SDK is skipped and listed with its minimum.
//
// Usage: node dart/tool/check.mjs <flutter sdk folder> [package filter]
//   e.g. node dart/tool/check.mjs D:\flutter-sdks\3.50.1
// Exit code 1 when any package fails.
/* global console, process -- Node script */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dartRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const [sdk, filter] = process.argv.slice(2);
if (!sdk) {
  console.error('Usage: node dart/tool/check.mjs <flutter sdk folder> [package filter]');
  process.exit(2);
}
const flutter = join(sdk, 'bin', process.platform === 'win32' ? 'flutter.bat' : 'flutter');
const env = {
  ...process.env,
  PATH: `${join(sdk, 'bin')}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`,
};

const run = (args, cwd) => {
  const r = spawnSync(flutter, args, {
    cwd,
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

const about = run(['--version'], dartRoot).out;
const version = /Flutter (\d+\.\d+\.\d+)/.exec(about)?.[1];
const dart = /Dart (\d+\.\d+\.\d+)/.exec(about)?.[1];
if (!version) throw new Error(`No Flutter in ${sdk}`);
const parts = (v) => v.split('.').map(Number);
const atLeast = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return true;
};

/** Every folder with a pubspec.yaml: _bridge, <plugin>/v<major>, tapframe_flutter. */
function packages() {
  const out = [join(dartRoot, 'tapframe_shims', '_bridge'), join(dartRoot, 'tapframe_flutter')];
  const shims = join(dartRoot, 'tapframe_shims');
  for (const plugin of readdirSync(shims).filter((d) => !d.startsWith('_') && !d.startsWith('.'))) {
    for (const major of readdirSync(join(shims, plugin)).filter((d) => /^v\d/.test(d))) {
      out.push(join(shims, plugin, major));
    }
  }
  return out.filter((d) => existsSync(join(d, 'pubspec.yaml')));
}

const rows = [];
let failed = false;
for (const dir of packages()) {
  const name = relative(dartRoot, dir).replaceAll('\\', '/');
  if (filter && !name.includes(filter)) continue;
  const pubspec = readFileSync(join(dir, 'pubspec.yaml'), 'utf8');
  const floor = /^\s+flutter:\s*['"]?>=\s*(\d+\.\d+\.\d+)/m.exec(pubspec)?.[1];
  const dartFloor = /^\s+sdk:\s*['"]?(?:\^|>=\s*)(\d+\.\d+\.\d+)/m.exec(pubspec)?.[1];
  if ((floor && !atLeast(version, floor)) || (dart && dartFloor && !atLeast(dart, dartFloor))) {
    rows.push([name, `skipped: needs Flutter ${floor ?? '?'} and Dart ${dartFloor ?? '?'}`]);
    continue;
  }
  const steps = [];
  const get = run(['pub', 'get'], dir);
  steps.push(get.ok ? 'pub get ok' : 'pub get FAILED');
  let analyze = { ok: false, out: '' };
  if (get.ok) {
    analyze = run(['analyze'], dir);
    steps.push(analyze.ok ? 'analyze clean' : 'analyze FAILED');
  }
  let test = { ok: true, out: '' };
  if (get.ok && existsSync(join(dir, 'test'))) {
    test = run(['test'], dir);
    const passed = /\+(\d+)(?:[^\n]*)All tests passed/.exec(test.out)?.[1];
    steps.push(test.ok ? `tests ${passed ?? '?'} passed` : 'tests FAILED');
  }
  if (!get.ok || !analyze.ok || !test.ok) {
    failed = true;
    const out = !get.ok ? get.out : !analyze.ok ? analyze.out : test.out;
    console.log(`\n--- ${name}\n${out.trim().split('\n').slice(-30).join('\n')}`);
  }
  rows.push([name, steps.join(', ')]);
}

console.log(`\nFlutter ${version} (Dart ${dart})`);
for (const [name, result] of rows) console.log(`  ${name.padEnd(36)} ${result}`);
process.exit(failed ? 1 : 0);
