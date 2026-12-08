/// <reference lib="dom" />
// M3.1 Expo E2E, Mobile mode (spec › Testing › End-to-end): fixtures/expo-basic in the playground
// with Playwright's iPhone 13 profile (coarse pointer, 390 px, touch) in Chromium, Firefox and
// WebKit. Playwright emulation on Windows, not a real iPhone (D9).
import { devices, expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };

// Without defaultBrowserType: each project keeps its own browser.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
test.use({ ...iPhone, testIdAttribute: 'data-testid' });

const open = (page: Page) => page.goto('http://localhost:4280/');
const player = (page: Page) => page.locator('#p0');
const overlay = (page: Page) => player(page).locator('dialog.overlay');
const app = (page: Page) => page.frameLocator('#p0 iframe');
const title = (page: Page) => app(page).getByText('Tapframe Fixture', { exact: true }).first();
const ends = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __events: PlayerEvent[] }).__events.filter((e) => e.type === 'end'),
  );

// Warm-up, as in expo.spec.ts (DECISIONS M1.13-a), in case this file runs on its own. The context
// gets this file's iPhone profile too, so it opens the demo the phone way.
test.beforeAll(async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page);
  await page.locator('#p0').getByRole('button', { name: 'Open demo' }).tap();
  await expect(title(page)).toBeVisible({ timeout: 30_000 });
  await context.close();
});

test('Mobile mode: the poster card, then the "Open demo" overlay with the app; touch works; close ends once', async ({
  page,
}) => {
  await open(page);
  // The poster card instead of the frame.
  const openButton = player(page).getByRole('button', { name: 'Open demo' });
  await expect(openButton).toBeVisible();
  await expect(player(page).locator('.stage')).toBeHidden();
  await expect(page.locator('#p0 iframe')).toHaveCount(0);

  // A full-screen modal named after the app, the app at the viewport size, page scroll locked.
  await openButton.tap();
  await expect(overlay(page)).toBeVisible();
  await expect(title(page)).toBeVisible({ timeout: 15_000 });
  const name = await player(page).locator('.mcard .name').textContent();
  await expect(page.getByRole('dialog', { name: `${name} demo` })).toBeVisible();
  const vp = page.viewportSize()!;
  expect(await player(page).locator('iframe').boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: vp.width,
    height: vp.height,
  });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
    'hidden',
  );

  // Real touch input reaches the app; the player's share sheet is drawn inside the overlay.
  await app(page).getByTestId('btn-Share').tap();
  const sheet = overlay(page).getByRole('dialog', { name: 'Share' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(app(page).getByTestId('result')).toHaveText('Share: closed');

  // The close button: the overlay and the iframe go, one end with reason user, scroll unlocked.
  await player(page).getByRole('button', { name: 'Close demo' }).tap();
  await expect(overlay(page)).toBeHidden();
  await expect(page.locator('#p0 iframe')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect((await ends(page)).map((e) => e.detail!.reason)).toEqual(['user']);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe(
    'hidden',
  );
});
