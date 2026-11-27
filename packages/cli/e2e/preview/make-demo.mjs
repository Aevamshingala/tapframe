// Packs the small demo the preview E2E plays (with @tapframe/core, as the build does).
import { mkdirSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
import { TextEncoder } from 'node:util';
import { injectClientHtml, pack } from '@tapframe/core';

const html = injectClientHtml(
  '<!doctype html><html><head><meta charset="utf-8"><title>Preview E2E</title></head>' +
    '<body><h1>Preview E2E</h1><button id="toast" onclick="window.__tapframe.send(&quot;toast.show&quot;, { text: &quot;Saved from the demo&quot; })">Toast</button></body></html>',
);
const { data } = pack({
  manifest: {
    format: 1,
    id: 'com.tapframe.preview',
    name: 'Preview E2E',
    version: '1.0.0',
    buildId: '01HF7YAT00ABCDEFGHJKMNPQRS',
    createdAt: '2026-11-26T10:00:00.000Z',
    cliVersion: '0.0.0',
    framework: 'expo',
    runtime: 'web',
    entry: 'app/index.html',
    basePath: '/app/',
    device: { preset: 'pixel-8' },
    platformLook: 'android',
    statusBar: { style: 'dark-content', background: '#ffffff' },
    shims: {},
  },
  files: new Map([['app/index.html', new TextEncoder().encode(html)]]),
});
mkdirSync(new URL('../.out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../.out/demo.tapframe', import.meta.url), data);
