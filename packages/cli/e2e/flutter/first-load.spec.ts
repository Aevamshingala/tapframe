/// <reference lib="dom" />
// First-load measurement for Flutter (spec › Testing › First-load measurement, DECISIONS M2.1-g):
// play click → `app.started` and → Flutter's first visible frame, in `tapframe preview`, Chromium,
// cache cleared (a fresh context per run), no throttling, 5 runs, median, with the per-phase
// breakdown. The first frame is Flutter's own `flutter-first-frame` window event (DECISIONS
// M2.6-c). `app.started` over 3 s fails, as for Expo; a first frame over 3 s is recorded as a
// performance gap (annotation), not a failure: the goal isn't changed to fit.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// Tracing records the 13.9 MB file download and adds ~1.6 s to every run (DECISIONS M2.6-c).
test.use({ trace: 'off' });

const RUNS = 5;
const GOAL_MS = 3000;

type Run = {
  startedMs: number;
  firstFrameMs: number;
  fetchMs: number;
  unzipHashMs: number;
  cacheWriteMs: number;
  appBootMs: number;
};

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};
test('first load of fixtures/flutter-basic: median of 5 runs', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Measured in Chromium only (spec)');
  test.setTimeout(180_000);
  const runs: Run[] = [];
  // Run 0 is the warm-up (DECISIONS M1.13-a) and isn't counted: this file runs before the other
  // Flutter tests, so it would otherwise measure the browser's first Cache Storage write and
  // service worker start. Each counted run still has a fresh context (cache cleared).
  for (let i = 0; i <= RUNS; i++) {
    const context = await browser.newContext();
    // In the app frame, before Flutter's own scripts: note when Flutter reports its first frame.
    // Times are epoch milliseconds (timeOrigin + now), comparable between host page and frame.
    await context.addInitScript(() => {
      if (!location.pathname.startsWith('/app/')) return;
      addEventListener('flutter-first-frame', () => {
        (window as unknown as { __firstFrame?: number }).__firstFrame =
          performance.timeOrigin + performance.now();
      });
    });
    const page = await context.newPage();
    await page.goto('http://localhost:4280/');
    await page.locator('#p0').locator('.play').waitFor();
    await page.evaluate(() => {
      const w = window as unknown as { __appStarted?: { at: number; payload: unknown } };
      addEventListener('message', (e) => {
        const d = e.data as { type?: string; payload?: unknown } | null;
        if (d?.type === 'app.started' && !w.__appStarted)
          w.__appStarted = { at: performance.timeOrigin + performance.now(), payload: d.payload };
      });
    });
    const t0 = await page.evaluate(() => {
      const t = performance.timeOrigin + performance.now();
      (document.querySelector('#p0') as HTMLElement)
        .shadowRoot!.querySelector<HTMLButtonElement>('.play')!
        .click();
      return t;
    });
    const started = await page.waitForFunction(
      () =>
        (window as unknown as { __appStarted?: { at: number; payload: { appBootMs: number } } })
          .__appStarted ?? null,
      null,
      { timeout: 30_000 },
    );
    const { at, payload } = (await started.jsonValue()) as {
      at: number;
      payload: { appBootMs: number };
    };
    await expect
      .poll(() => page.frames().some((f) => f.url().includes('/app/')), { timeout: 30_000 })
      .toBe(true);
    const frame = page.frames().find((f) => f.url().includes('/app/'))!;
    const firstFrame = await frame.waitForFunction(
      () => (window as unknown as { __firstFrame?: number }).__firstFrame ?? null,
      null,
      { timeout: 30_000 },
    );
    const fetchMs = await page.evaluate(() => {
      const entry = performance
        .getEntriesByType('resource')
        .find((e) => e.name.endsWith('/demo.tapframe'));
      return entry ? entry.duration : NaN;
    });
    const timings = await frame.evaluate(
      () =>
        (
          window as unknown as {
            __tapframe_boot: { timings: { unzipHashMs: number; cacheWriteMs: number } };
          }
        ).__tapframe_boot.timings,
    );
    if (i > 0)
      runs.push({
        startedMs: Math.round(at - t0),
        firstFrameMs: Math.round(((await firstFrame.jsonValue()) as number) - t0),
        fetchMs: Math.round(fetchMs),
        unzipHashMs: timings.unzipHashMs,
        cacheWriteMs: timings.cacheWriteMs,
        appBootMs: Math.round(payload.appBootMs),
      });
    await context.close();
  }
  const report = {
    runs,
    medianStartedMs: median(runs.map((r) => r.startedMs)),
    medianFirstFrameMs: median(runs.map((r) => r.firstFrameMs)),
    medianBreakdownMs: {
      fetch: median(runs.map((r) => r.fetchMs)),
      unzipHash: median(runs.map((r) => r.unzipHashMs)),
      cacheWrite: median(runs.map((r) => r.cacheWriteMs)),
      appBoot: median(runs.map((r) => r.appBootMs)),
    },
  };
  console.log(`first load (flutter-basic): ${JSON.stringify(report)}`);
  writeFileSync(
    join(test.info().outputDir, '..', 'first-load-flutter.json'),
    JSON.stringify(report, null, 2),
  );
  await test.info().attach('first-load-flutter.json', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  if (report.medianFirstFrameMs > GOAL_MS)
    test.info().annotations.push({
      type: 'performance gap (M2.1-g)',
      description: `median play click → first frame ${report.medianFirstFrameMs} ms > ${GOAL_MS} ms`,
    });
  expect(report.medianStartedMs, 'median play click → app.started').toBeLessThanOrEqual(GOAL_MS);
});
