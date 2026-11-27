/// <reference lib="dom" />
// First-load measurement (spec › Testing › First-load measurement): play click → `app.started`, in
// `tapframe preview`, Chromium, cache cleared (a fresh context per run), no throttling, 5 runs,
// median, with the per-phase breakdown. Over 3 s fails: report the breakdown and stop.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const RUNS = 5;
const GOAL_MS = 3000;

type Run = {
  totalMs: number;
  fetchMs: number;
  unzipHashMs: number;
  cacheWriteMs: number;
  appBootMs: number;
};

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

test('first load of fixtures/expo-basic: median of 5 runs ≤ 3 s', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Measured in Chromium only (spec)');
  test.setTimeout(120_000);
  const runs: Run[] = [];
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('http://localhost:4280/');
    await page.locator('#p0').locator('.play').waitFor();
    // app.started's payload (appBootMs), as the player receives it from the app frame.
    await page.evaluate(() => {
      const w = window as unknown as { __appStarted?: unknown };
      addEventListener('message', (e) => {
        const d = e.data as { type?: string; payload?: unknown } | null;
        if (d?.type === 'app.started' && !w.__appStarted) w.__appStarted = d.payload;
      });
    });
    const t0 = await page.evaluate(() => {
      const t = performance.now();
      (document.querySelector('#p0') as HTMLElement)
        .shadowRoot!.querySelector<HTMLButtonElement>('.play')!
        .click();
      return t;
    });
    const started = await page.waitForFunction(
      () => {
        const w = window as unknown as {
          __events: { type: string; t: number }[];
          __appStarted?: { appBootMs?: number };
        };
        const screen = w.__events.find((e) => e.type === 'screen');
        return screen && w.__appStarted
          ? { t: screen.t, appBootMs: w.__appStarted.appBootMs }
          : null;
      },
      null,
      { timeout: 30_000 },
    );
    const { t, appBootMs } = (await started.jsonValue()) as { t: number; appBootMs: number };
    const fetchMs = await page.evaluate(() => {
      const entry = performance
        .getEntriesByType('resource')
        .find((e) => e.name.endsWith('/demo.tapframe'));
      return entry ? entry.duration : NaN;
    });
    const frame = page.frames().find((f) => f.url().includes('/app/'))!;
    const timings = await frame.evaluate(
      () =>
        (
          window as unknown as {
            __tapframe_boot: { timings: { unzipHashMs: number; cacheWriteMs: number } };
          }
        ).__tapframe_boot.timings,
    );
    runs.push({
      totalMs: Math.round(t - t0),
      fetchMs: Math.round(fetchMs),
      unzipHashMs: timings.unzipHashMs,
      cacheWriteMs: timings.cacheWriteMs,
      appBootMs: Math.round(appBootMs),
    });
    await context.close();
  }
  const report = {
    runs,
    medianMs: median(runs.map((r) => r.totalMs)),
    medianBreakdownMs: {
      fetch: median(runs.map((r) => r.fetchMs)),
      unzipHash: median(runs.map((r) => r.unzipHashMs)),
      cacheWrite: median(runs.map((r) => r.cacheWriteMs)),
      appBoot: median(runs.map((r) => r.appBootMs)),
    },
  };
  console.log(`first load (expo-basic): ${JSON.stringify(report)}`);
  writeFileSync(
    join(test.info().outputDir, '..', 'first-load.json'),
    JSON.stringify(report, null, 2),
  );
  await test.info().attach('first-load.json', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  expect(report.medianMs, 'median play click → app.started').toBeLessThanOrEqual(GOAL_MS);
});
