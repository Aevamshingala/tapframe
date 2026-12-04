/// <reference lib="dom" />
// M2.6 Flutter E2E, Loads row (spec › Testing › End-to-end). A timing test, in its own file because
// tracing (on for the other tests) records the 13.9 MB download and slows the load (DECISIONS
// M2.6-c), and `trace` can only be set per file.
import { expect, test } from '@playwright/test';
import { app, open, player, TEST_ID_ATTRIBUTE, title, warmUp } from './helpers.js';

test.use({ testIdAttribute: TEST_ID_ATTRIBUTE, trace: 'off' });
warmUp();

const GOAL_MS = 5_000;

test('Loads: "Tapframe Fixture" visible within 5 s of the click; the app knows it is a demo', async ({
  page,
  browserName,
}) => {
  await open(page);
  await player(page).locator('.play').click();
  const t0 = Date.now();
  // Functional checks first, with a generous timeout, so they fail normally in every browser.
  await expect(title(page)).toHaveText('Tapframe Fixture', { timeout: 60_000 });
  const elapsedMs = Date.now() - t0;
  await expect(app(page).getByTestId('demo')).toHaveText('Demo: true');
  test.info().annotations.push({ type: 'load time', description: `${elapsedMs} ms` });

  // Performance gap, not a changed goal (DECISIONS M2.6-e): in Firefox loading and caching the
  // 13.9 MB file takes ~7 s (M2.1-h size gap). Marked here, after the functional checks, so it
  // covers the 5 s check only. Playwright reports it if Firefox starts passing; the
  // size/first-frame optimisation task removes this line.
  test.fail(browserName === 'firefox', 'Flutter first load in Firefox exceeds 5 s (M2.6-e)');
  expect(elapsedMs, `title visible within ${GOAL_MS} ms of the click`).toBeLessThanOrEqual(GOAL_MS);
});
