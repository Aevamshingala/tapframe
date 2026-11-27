// .tapframe files for the player E2E suite (M1.5), packed with @tapframe/core as the CLI will.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { injectClientHtml, pack, type PackInput } from '@tapframe/core';
import { strToU8, unzipSync, zipSync } from 'fflate';

export const OUT = join(import.meta.dirname, '.out');

type Manifest = PackInput['manifest'];

const manifest = (
  name: string,
  shims: Manifest['shims'] = {},
  look: Pick<Manifest, 'platformLook' | 'statusBar'> = {
    platformLook: 'android',
    statusBar: { style: 'light-content', background: '#1e3a8a' },
  },
): Manifest => ({
  format: 1,
  id: 'com.tapframe.fixture',
  name,
  version: '1.0.0',
  buildId: '01JD8Z5K4Q2W3E4R5T6Y7U8I9O',
  createdAt: '2026-11-21T10:00:00.000Z',
  cliVersion: '0.0.0',
  framework: 'expo',
  runtime: 'web',
  entry: 'app/index.html',
  basePath: '/app/',
  device: { preset: 'pixel-8' },
  ...look,
  shims,
  seed: { storage: 'seed/storage.json' },
  exclude: ['/settings/delete-account'],
});

/** One button per bridge message the player acts out; results are written to #result. */
const APP = injectClientHtml(`<!doctype html>
<html><head><meta charset="utf-8"><title>Fixture</title>
<style>body{font:16px sans-serif;margin:0;padding:12px}button{display:block;margin:6px 0;padding:8px}</style></head>
<body><h1>Tapframe Fixture</h1>
<p>Screen: <span id="screen"></span> · Count: <span id="count"></span> · Result: <span id="result"></span></p>
<button id="haptics">Haptics</button><button id="notify">Notify</button><button id="share">Share</button>
<button id="buy">Buy</button><button id="bio">Biometric</button><button id="camera">Camera</button>
<button id="toast">Toast</button><button id="loc">Location</button><button id="counter">Counter</button>
<button id="details">Details</button><button id="delete">Delete account</button>
<script>
const t = window.__tapframe;
const $ = (id) => document.getElementById(id);
const result = (v) => { $('result').textContent = v; };
const render = () => {
  $('screen').textContent = location.pathname.replace(/^\\/app/, '') || '/';
  $('count').textContent = localStorage.getItem('counter') ?? '0';
};
const on = (id, fn) => $(id).addEventListener('click', fn);
on('haptics', () => navigator.vibrate(50));
on('notify', () => t.send('notification.show', { title: 'Tapframe Fixture', body: 'Hello from the demo' }));
on('share', async () => result((await t.send('share.open', { url: 'https://example.com' })).action));
on('buy', async () => result((await t.send('purchase.sheet', { productId: 'pro', title: 'Pro', price: '$4.99' })).result));
on('bio', async () => result(String((await t.send('biometric.prompt', { reason: 'Unlock the demo' })).success)));
on('camera', async () => result('camera ' + (await t.send('camera.capture', { source: 'camera' })).ok));
on('toast', () => t.send('toast.show', { text: 'Saved' }));
on('loc', () => t.send('location.icon', { active: true }));
on('counter', () => { localStorage.setItem('counter', String(Number(localStorage.getItem('counter') ?? 0) + 1)); render(); });
on('details', () => { history.pushState(null, '', '/app/details'); render(); });
on('delete', () => { history.pushState(null, '', '/app/settings/delete-account'); render(); });
addEventListener('popstate', render);
render();
</script></body></html>`);

const demo = (name: string, shims?: Manifest['shims'], look?: Parameters<typeof manifest>[2]) =>
  pack({
    manifest: manifest(name, shims, look),
    files: new Map([
      ['app/index.html', strToU8(APP)],
      ['seed/storage.json', strToU8(JSON.stringify({ localStorage: { counter: '3' } }))],
    ]),
  }).data;

export function writeFixtures(): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'demo.tapframe'), demo('Tapframe Fixture'));
  // The camera shim's webcam option: the player adds allow="camera" (M1.5-b).
  writeFileSync(
    join(OUT, 'webcam.tapframe'),
    demo('Tapframe Fixture', {
      'expo-image-picker': { shim: 'camera', options: { webcam: true } },
    }),
  );
  // iOS look with a dark-on-white status bar, for the visual tests (M1.13).
  writeFileSync(
    join(OUT, 'ios.tapframe'),
    demo(
      'Tapframe Fixture',
      {},
      {
        platformLook: 'ios',
        statusBar: { style: 'dark-content', background: '#ffffff' },
      },
    ),
  );
  // App code changed after packing: hashes no longer match.
  const entries = unzipSync(demo('Tapframe Fixture'));
  entries['app/index.html'] = strToU8(APP.replace('Tapframe Fixture', 'Tampered Fixture'));
  writeFileSync(
    join(OUT, 'tampered.tapframe'),
    zipSync({ 'manifest.json': entries['manifest.json']!, ...entries }),
  );
}
