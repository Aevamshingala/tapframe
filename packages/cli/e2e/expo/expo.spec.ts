/// <reference lib="dom" />
// M1.13 Expo E2E (spec › Testing › End-to-end): fixtures/expo-basic built with the CLI, served by
// `tapframe preview`, played in the playground page. Mobile mode is M3.1 and drag-scroll is
// Flutter-only, so those rows aren't here. M3.5 adds the RevenueCat, Apple sign-in and Sensors
// buttons (spec › Writing a new shim, step 5).
import { expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };

const open = (page: Page, query = '') => page.goto(`http://localhost:4280/?${query}`);
const player = (page: Page, id = 'p0') => page.locator(`#${id}`);
const app = (page: Page, id = 'p0') => page.frameLocator(`#${id} iframe`);
const title = (page: Page, id = 'p0') =>
  app(page, id).getByText('Tapframe Fixture', { exact: true }).first();
const result = (page: Page, id = 'p0') => app(page, id).getByTestId('result');
const tap = (page: Page, testId: string, id = 'p0') => app(page, id).getByTestId(testId).click();
const events = (page: Page, type: string) =>
  page.evaluate(
    (t) => (window as unknown as { __events: PlayerEvent[] }).__events.filter((e) => e.type === t),
    type,
  );

/** Clicks play and waits for the fixture's home screen. */
async function play(page: Page, id = 'p0', timeout = 15_000) {
  await player(page, id).locator('.play').click();
  await expect(title(page, id)).toBeVisible({ timeout });
}

test.use({ testIdAttribute: 'data-testid' });

// Warm-up (DECISIONS M1.13-a): the first load in a newly launched Firefox pays a one-off ~3 s for
// its first Cache Storage write and service worker start (5.8 s click → app). Every test still
// gets a fresh context; this only makes Loads measure a running browser, not its process start.
test.beforeAll(async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page);
  await play(page, 'p0', 30_000);
  await context.close();
});

test('Loads: "Tapframe Fixture" visible within 5 s of the click', async ({ page }) => {
  await open(page);
  await play(page, 'p0', 5_000);
});

test('Haptics: the stage shakes', async ({ page }) => {
  await open(page);
  await play(page);
  // The class stays on for only 200 ms (SHAKE_MS), shorter than expect's polling can rely on, so
  // record it with a MutationObserver attached before the tap.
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

test('RevenueCat: a cancelled sheet, then a purchase that unlocks the entitlement', async ({
  page,
}) => {
  await open(page);
  await play(page);
  const sheet = player(page).getByRole('dialog', { name: 'Purchase' });
  await tap(page, 'btn-Subscribe');
  await expect(sheet).toContainText('Fixture Pro Monthly');
  await expect(sheet).toContainText('$1.99');
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(result(page)).toHaveText('Subscribe: cancelled');
  await tap(page, 'btn-Subscribe');
  await sheet.getByRole('button', { name: 'Buy', exact: true }).click();
  await expect(result(page)).toHaveText('Subscribe: pro active');
});

test('Restore: react-native-purchases sees what react-native-iap bought', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Restore');
  await expect(result(page)).toHaveText('Restore: nothing to restore');
  await tap(page, 'btn-Buy');
  await player(page).getByRole('button', { name: 'Buy', exact: true }).click();
  await expect(result(page)).toHaveText('Buy: purchased');
  await tap(page, 'btn-Restore');
  await expect(result(page)).toHaveText('Restore: fixture.pro');
});

test('Apple sign in: the styled button signs in the demo user', async ({ page }) => {
  await open(page);
  await play(page);
  const button = app(page).getByTestId('btn-Apple');
  await expect(button).toHaveText('Sign in with Apple');
  await expect(button).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await button.click();
  await expect(result(page)).toHaveText('Apple sign in: signed in as Demo User');
});

test('Sensors: an accelerometer reading from options.values, in g', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Sensors');
  // tapframe.config.json: x 4.9, z -1 m/s²; y keeps its 9.81 default (÷ 9.80665 → g).
  await expect(result(page)).toHaveText('Sensors: x 0.50, y 1.00, z -0.10');
});

test('Camera: the sample image size', async ({ page }) => {
  await open(page);
  await play(page);
  await tap(page, 'btn-Camera');
  await expect(result(page)).toHaveText('Camera: 1080x1440');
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
  // A restart is a full reload of the app frame: same budget as play().
  await expect.poll(async () => (await events(page, 'start')).length, { timeout: 15_000 }).toBe(2);
  await expect(app(page).getByTestId('counter')).toHaveText('Count: 3');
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

test('Two demos: each keeps its own counter', async ({ page }) => {
  await open(page, 'count=2');
  await play(page, 'p0');
  await play(page, 'p1');
  await app(page, 'p0').getByTestId('counter').click();
  await expect(app(page, 'p0').getByTestId('counter')).toHaveText('Count: 4');
  await expect(app(page, 'p1').getByTestId('counter')).toHaveText('Count: 3');
});
