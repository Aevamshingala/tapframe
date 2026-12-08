// Writes public/demo.tapframe: a one-page demo packed with @tapframe/core as the CLI packs a build
// (manifest first, hashes, client scripts injected). "Details" changes the route, so the player
// dispatches `screen`. Run `pnpm build` at the repo root first (it builds @tapframe/core).
/* global console, TextEncoder */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { injectClientHtml, pack } from '@tapframe/core';

const APP = `<!doctype html>
<html><head><meta charset="utf-8"><title>Tapframe Fixture</title>
<style>body{font:16px sans-serif;margin:0;padding:12px}button{display:block;margin:6px 0;padding:8px}</style></head>
<body><h1>Tapframe Fixture</h1>
<p>Screen: <span id="screen"></span></p>
<button id="details">Details</button><button id="home">Home</button>
<script>
const render = () => {
  document.getElementById('screen').textContent = location.pathname.replace(/^\\/app/, '') || '/';
};
const go = (path) => { history.pushState(null, '', '/app' + path); render(); };
document.getElementById('details').addEventListener('click', () => go('/details'));
document.getElementById('home').addEventListener('click', () => go('/'));
addEventListener('popstate', render);
render();
</script></body></html>`;

const enc = new TextEncoder();
const { data } = pack({
  manifest: {
    format: 1,
    id: 'com.tapframe.fixture.next',
    name: 'Tapframe Fixture',
    version: '1.0.0',
    buildId: '01JD8Z5K4Q2W3E4R5T6Y7U8I9O',
    createdAt: '2026-12-07T10:00:00.000Z',
    cliVersion: '0.0.0',
    framework: 'expo',
    runtime: 'web',
    entry: 'app/index.html',
    basePath: '/app/',
    device: { preset: 'pixel-8' },
    platformLook: 'android',
    statusBar: { style: 'light-content', background: '#1e3a8a' },
    shims: {},
  },
  files: new Map([['app/index.html', enc.encode(injectClientHtml(APP))]]),
});

const out = join(import.meta.dirname, '..', 'public');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'demo.tapframe'), data);
console.log(`Wrote ${join(out, 'demo.tapframe')} (${data.byteLength} bytes)`);
