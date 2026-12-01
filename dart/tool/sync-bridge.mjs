// Copies the bridge source (dart/tapframe_shims/_bridge/lib/) into every shim's
// lib/src/tapframe/bridge/, so each shim stays a self-contained package (build step 1 copies one
// shim folder). adapter-flutter's tests fail when a copy differs from the source.
//
// Usage: node dart/tool/sync-bridge.mjs
/* global console -- Node script */
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'tapframe_shims');
const source = join(root, '_bridge', 'lib');
const files = readdirSync(source).filter((f) => f.endsWith('.dart'));

for (const plugin of readdirSync(root).filter((d) => !d.startsWith('_') && !d.startsWith('.'))) {
  for (const major of readdirSync(join(root, plugin)).filter((d) => /^v\d/.test(d))) {
    const dest = join(root, plugin, major, 'lib', 'src', 'tapframe', 'bridge');
    mkdirSync(dest, { recursive: true });
    for (const file of files) copyFileSync(join(source, file), join(dest, file));
    console.log(`${plugin}/${major}: ${files.length} files`);
  }
}
