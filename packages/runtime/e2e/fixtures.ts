// Hand-packed .tapframe files for the runtime smoke tests (M1.3), built with @tapframe/core.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { injectClientHtml, pack, type PackInput } from '@tapframe/core';
import { strToU8, unzipSync, zipSync } from 'fflate';

export const OUT = join(import.meta.dirname, '.out');
// Same site as the runtime (localhost), so only the worker's credentials: 'omit' keeps cookies out.
export const LIVE_API = 'http://localhost:4282';

const baseManifest = (seed: PackInput['manifest']['seed']): PackInput['manifest'] => ({
  format: 1,
  id: 'com.tapframe.smoke',
  name: 'Smoke',
  version: '1.0.0',
  buildId: '01JD8Z5K4Q2W3E4R5T6Y7U8I9O',
  createdAt: '2026-11-20T10:00:00.000Z',
  cliVersion: '0.0.0',
  framework: 'expo',
  runtime: 'web',
  entry: 'app/index.html',
  basePath: '/app/',
  device: { preset: 'pixel-8' },
  platformLook: 'android',
  statusBar: { style: 'dark-content', background: '#ffffff' },
  shims: {},
  seed,
  exclude: ['/settings/delete-account'],
});

const har = (entries: [string, string, string][]) =>
  JSON.stringify({
    log: {
      version: '1.2',
      entries: entries.map(([method, url, text]) => ({
        request: { method, url },
        response: {
          status: 200,
          headers: [
            { name: 'Content-Type', value: 'text/plain' },
            { name: 'Set-Cookie', value: 'leak=1' },
          ],
          content: { text },
        },
      })),
    },
  });

/**
 * The app reports what it could and couldn't reach, then posts `smoke.results`. client.js is
 * injected the way the build does it (core.injectClientHtml), so it sends its own `app.started`.
 */
const appHtml = (checks: string) =>
  injectClientHtml(`<!doctype html>
<html><head><meta charset="utf-8"></head>
<body><h1>Smoke</h1>
<div id="list" style="height:120px;overflow-y:auto"><button id="item" style="display:block;height:1200px;width:100%">item</button></div>
<script>
window.__clicks = 0;
document.getElementById('item').addEventListener('click', () => window.__clicks++);
(async () => {
  const out = {};
  const target = window.parent !== window ? window.parent : window.opener;
  const status = async (p) => { try { const r = await p; return r.status + ':' + (await r.text()); } catch (e) { return 'blocked'; } };
  addEventListener('securitypolicyviolation', (e) => { out.violation = e.violatedDirective; });
  navigator.serviceWorker.addEventListener('message', (e) => { out.missMessage = e.data; });
  const boot = window.__tapframe_boot;
  out.sessionId = boot && boot.sessionId;
  out.storage = boot && boot.storage;
  out.timings = boot && boot.timings;
  out.data = await status(fetch('/app/data.json'));
  out.deepLink = (await fetch('/app/some/deep/route', { headers: { accept: 'text/html' } })).status;
  out.missingAsset = (await fetch('/app/missing.js')).status;
  out.internalKey = (await fetch('/__seed/' + out.sessionId + '/boot.json')).status;
  out.seedFile = await status(fetch('/__seed/files/note.txt'));
  ${checks}
  // A demo page must not be able to create or overwrite sessions through the worker (SEC-R6).
  const ch = new MessageChannel();
  navigator.serviceWorker.controller.postMessage(
    { type: 'session.files', sessionId: 'forged_0123456789ab', manifest: {}, files: {} }, [ch.port2]);
  out.forgedStore = await new Promise((r) => { ch.port1.onmessage = (e) => r(e.data.error); });
  await new Promise((r) => setTimeout(r, 50));
  target.postMessage({ tapframe: 1, type: 'smoke.results', id: 'smoke', payload: {}, results: out }, '*');
})();
</script></body></html>`);

const flutterHtml = injectClientHtml(`<!doctype html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0"><flt-glass-pane style="display:block;height:300px"></flt-glass-pane>
<script>
const pane = document.querySelector('flt-glass-pane');
const canvas = pane.attachShadow({ mode: 'open' }).appendChild(document.createElement('canvas'));
canvas.style.cssText = 'display:block;width:100%;height:300px';
window.__pointers = [];
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
  addEventListener(type, (e) => window.__pointers.push({
    type, pointerType: e.pointerType, pointerId: e.pointerId, isPrimary: e.isPrimary,
    inShadow: e.composedPath()[0] === canvas, x: e.clientX, y: e.clientY, buttons: e.buttons,
  }));
</script></body></html>`);

const replayChecks = `
  out.replay = await status(fetch('https://api.fixture.test/hello?_=' + Date.now()));
  out.replayAgain = await status(fetch('https://api.fixture.test/hello'));
  out.miss = await status(fetch('https://api.fixture.test/missing?token=secret'));
  out.notRecordedOrigin = await status(fetch('https://not-recorded.test/x'));
  out.liveHostInReplayOnly = await status(fetch('${LIVE_API}/live'));
`;

const liveChecks = `
  out.live = await status(fetch('${LIVE_API}/live', { credentials: 'include' }));
  out.recordedOriginInLive = await status(fetch('https://api.fixture.test/hello'));
`;

export function writeFixtures(): void {
  mkdirSync(OUT, { recursive: true });

  const replay = (data: string) =>
    pack({
      manifest: baseManifest({
        storage: 'seed/storage.json',
        network: 'seed/network.har',
        liveHosts: ['localhost:4282'],
      }),
      files: new Map([
        ['app/index.html', strToU8(appHtml(replayChecks))],
        ['app/data.json', strToU8(data)],
        ['seed/files/note.txt', strToU8('seed file')],
        ['seed/storage.json', strToU8(JSON.stringify({ localStorage: { counter: '3' } }))],
        [
          'seed/network.har',
          strToU8(
            har([
              ['GET', 'https://api.fixture.test/hello', 'first recorded'],
              ['GET', 'https://api.fixture.test/hello?_=1', 'second recorded'],
              ['GET', `${LIVE_API}/live`, 'recorded live'],
            ]),
          ),
        ],
      ]),
    }).data;

  writeFileSync(join(OUT, 'demo-a.tapframe'), replay('{"demo":"A"}'));
  writeFileSync(join(OUT, 'demo-b.tapframe'), replay('{"demo":"B"}'));

  // M2.5: a Flutter-framework app that, like Flutter web, draws inside a shadow root and listens
  // for pointer events at the window. It records what it sees.
  writeFileSync(
    join(OUT, 'flutter.tapframe'),
    pack({
      manifest: { ...baseManifest({}), framework: 'flutter' },
      files: new Map([['app/index.html', strToU8(flutterHtml)]]),
    }).data,
  );

  writeFileSync(
    join(OUT, 'live.tapframe'),
    pack({
      manifest: baseManifest({
        network: 'seed/network.har',
        networkPolicy: 'live',
        liveHosts: ['localhost:4282'],
      }),
      files: new Map([
        ['app/index.html', strToU8(appHtml(liveChecks))],
        ['app/data.json', strToU8('{"demo":"live"}')],
        ['seed/files/note.txt', strToU8('seed file')],
        // In live mode this recording must be ignored completely (M1.2-a).
        ['seed/network.har', strToU8(har([['GET', `${LIVE_API}/live`, 'recorded live']]))],
      ]),
    }).data,
  );

  // Same file with one byte of app code changed after packing: hashes no longer match.
  const entries = unzipSync(replay('{"demo":"A"}'));
  entries['app/data.json'] = strToU8('{"demo":"tampered"}');
  writeFileSync(
    join(OUT, 'tampered.tapframe'),
    zipSync({ 'manifest.json': entries['manifest.json']!, ...entries }),
  );
}
