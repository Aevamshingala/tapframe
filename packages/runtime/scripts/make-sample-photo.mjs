// Generates the runtime's default sample photo (public/__tapframe/samples/photo.jpg) used by the
// camera shim (spec › Shims: camera). An original abstract image drawn on a canvas in headless
// Chromium, deterministic, so re-running it gives the same picture.
// Run from packages/runtime: node scripts/make-sample-photo.mjs
/* global console, document -- Node script; the page.evaluate body runs in Chromium */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
import { chromium } from '@playwright/test';

const OUT = new URL('../public/__tapframe/samples/photo.jpg', import.meta.url);
const WIDTH = 1080;
const HEIGHT = 1440;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const dataUrl = await page.evaluate(
    ([w, h]) => {
      let seed = 7;
      const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#1d3b53');
      bg.addColorStop(0.55, '#3f6e8c');
      bg.addColorStop(1, '#e9a66b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const colors = ['#f4d35e', '#ee964b', '#f95738', '#8ecae6', '#ffffff'];
      for (let i = 0; i < 14; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 80 + rand() * 320;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const color = colors[i % colors.length];
        g.addColorStop(0, color + 'aa');
        g.addColorStop(1, color + '00');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      return c.toDataURL('image/jpeg', 0.82);
    },
    [WIDTH, HEIGHT],
  );
  mkdirSync(new URL('.', OUT), { recursive: true });
  writeFileSync(OUT, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`wrote ${OUT.pathname} (${WIDTH}x${HEIGHT})`);
} finally {
  await browser.close();
}
