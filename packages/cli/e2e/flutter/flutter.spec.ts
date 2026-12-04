/// <reference lib="dom" />
// M2.6 Flutter E2E (spec › Testing › End-to-end): fixtures/flutter-basic built with the CLI, served
// by `tapframe preview`, played in the playground page. Widgets are found through Flutter's
// semantics tree (helpers.ts). Clicks are real mouse input, so they also go through client.js's
// touch conversion (M2.5). Loads is in loads.spec.ts; mobile mode is M3.1, as for Expo.
import { expect, test } from '@playwright/test';
import {
  app,
  events,
  open,
  play,
  player,
  result,
  tap,
  TEST_ID_ATTRIBUTE,
  title,
  warmUp,
} from './helpers.js';

test.use({ testIdAttribute: TEST_ID_ATTRIBUTE });
warmUp();

test('Haptics: the stage shakes', async ({ page }) => {
  await open(page);
  await play(page);
  // The class stays on for only 200 ms, so record it with a MutationObserver (as for Expo).
  const stage = player(page).locator('.stage');
  await stage.evaluate((el) => {
    const w = window as unknown as { __shook?: boolean };
    new MutationObserver(() => {
      if (el.classList.contains('shaking')) w.__shook = true;
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  await tap(page, 'btn-Haptics');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shook?: boolean }).__shook))
    .toBe(true);
  await expect(result(page)).toHaveText('Haptics: done');
});

test('Notification: a banner with the fixture’s title', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Notify');
  const banner = player(page).locator('.banner');
  await expect(banner).toContainText('Tapframe Fixture');
  await expect(banner).toContainText('Hello from the fixture');
  await expect(result(page)).toHaveText('Notify: shown');
});

test('Share: choosing Close closes the sheet; the result shows "Share: closed"', async ({
  page,
}) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Share');
  const sheet = player(page).getByRole('dialog', { name: 'Share' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(result(page)).toHaveText('Share: closed');
});

test('Purchase: choosing Buy shows "purchased"', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Buy');
  await player(page).getByRole('button', { name: 'Buy', exact: true }).click();
  await expect(result(page)).toHaveText('Buy: purchased');
});

test('Camera: the sample image size', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Camera');
  await expect(result(page)).toHaveText('Camera: 1080x1440');
});

test('Location, sign-in, biometrics and sensors return their demo values', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Location');
  await expect(result(page)).toHaveText('Location: 51.5072, -0.1276');
  await tap(page, 'btn-Sign in');
  await expect(result(page)).toHaveText('Sign in: signed in as Demo User');
  await tap(page, 'btn-Sensors');
  await expect(result(page)).toHaveText('Sensors: 0.00, 9.81, 0.00');
  await tap(page, 'btn-Biometric');
  await player(page)
    .getByRole('dialog', { name: 'Fingerprint' })
    .getByRole('button', { name: 'Touch the sensor' })
    .click();
  await expect(result(page)).toHaveText('Biometric: success');
});

test('Storage: the counter resets to the seed value on restart', async ({ page }) => {
  await open(page);
  await play(page);
  const counter = app(page).getByTestId('counter');
  await expect(counter).toHaveText('Count: 3');
  await counter.click();
  await expect(counter).toHaveText('Count: 4');
  await counter.click();
  await expect(counter).toHaveText('Count: 5');
  await player(page).getByRole('button', { name: 'Restart demo' }).click();
  await expect.poll(async () => (await events(page, 'start')).length, { timeout: 15_000 }).toBe(2);
  await expect(app(page).getByTestId('counter')).toHaveText('Count: 3', { timeout: 15_000 });
});

test('Network replay: the recorded response is shown; no request leaves the test', async ({
  page,
  context,
}) => {
  const external: string[] = [];
  await context.route(
    (url) => url.protocol.startsWith('http') && !/^localhost:428[01]$/.test(url.host),
    (route) => {
      external.push(route.request().url());
      return route.abort();
    },
  );
  await open(page);
  await play(page);
  await expect(app(page).getByTestId('api')).toHaveText('API: Hello from the recorded network');
  expect(external).toEqual([]);
});

test('Routing: details, then the back control; screen events for both', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'link-details');
  await expect(app(page).getByTestId('details')).toBeVisible();
  await player(page).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(title(page)).toBeVisible();
  await expect
    .poll(async () => (await events(page, 'screen')).map((e) => e.detail?.path))
    .toEqual(expect.arrayContaining(['/', '/details']));
  const paths = (await events(page, 'screen')).map((e) => e.detail?.path);
  expect(paths.lastIndexOf('/')).toBeGreaterThan(paths.indexOf('/details'));
});

test('Excluded route: the toast, and still on the previous screen', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'link-delete');
  await expect(player(page).locator('.toast')).toHaveText('Not available in this demo');
  await expect(title(page)).toBeVisible();
  await expect(app(page).getByTestId('delete-account')).toHaveCount(0);
});

test('Timeout: the "Demo ended" overlay and an end event with reason timeout', async ({ page }) => {
  await open(page, 'sessionMs=3000');
  await play(page);
  await expect(player(page).locator('.card')).toContainText('Demo ended', { timeout: 8_000 });
  await expect(player(page).locator('iframe')).toHaveCount(0);
  expect((await events(page, 'end'))[0]?.detail).toMatchObject({ reason: 'timeout' });
});

test('Drag scroll: a mouse drag on the list moves it; a drag is not a tap', async ({ page }) => {
  await open(page);
  await play(page);
  const before = (await title(page).boundingBox())!;
  const frame = (await player(page).locator('iframe').boundingBox())!;
  const x = frame.x + frame.width / 2;
  const y = frame.y + frame.height * 0.75;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 200, { steps: 20 });
  // Hold still before releasing, so Flutter adds no fling and the offset is the drag's.
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect
    .poll(async () => (await title(page).boundingBox())?.y ?? -Infinity)
    .toBeLessThan(before.y - 100);
  // The drag started over the button grid or the list; nothing was tapped.
  await expect(result(page)).toHaveText('Tap a button');
  await expect(app(page).getByTestId('counter')).toHaveText('Count: 3');
});

test('Two demos: each keeps its own counter', async ({ page }) => {
  await open(page, 'count=2');
  await play(page, 'p0');
  await play(page, 'p1');
  // The players are stacked; Playwright doesn't scroll the page for a node in Flutter's semantics
  // tree inside the frame, so bring p0 back into view first.
  await player(page, 'p0').scrollIntoViewIfNeeded();
  await app(page, 'p0').getByTestId('counter').click();
  await expect(app(page, 'p0').getByTestId('counter')).toHaveText('Count: 4');
  await expect(app(page, 'p1').getByTestId('counter')).toHaveText('Count: 3');
});
