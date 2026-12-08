/// <reference lib="dom" />
// M3.1 player E2E: phone/tablet mode with the real runtime, iPhone 13 profile (coarse pointer,
// 390 px) in Chromium, Firefox and WebKit. Playwright emulation on Windows, not a real iPhone (D9).
import { devices, expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };

// Without defaultBrowserType: each project keeps its own browser.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose
const { defaultBrowserType, ...iPhone } = devices['iPhone 13'];
test.use(iPhone);

const open = (page: Page, query = '') =>
  page.goto(`http://localhost:4280/pages/players.html?${query}`);
const player = (page: Page) => page.locator('#p0');
const overlay = (page: Page) => player(page).locator('dialog.overlay');
const app = (page: Page) => page.frameLocator('#p0 iframe');
const ends = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __events: PlayerEvent[] }).__events.filter((e) => e.type === 'end'),
  );
const htmlOverflow = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).overflow);

/** Makes the host page scrollable and scrolls it a little, so a scroll lock is observable. */
async function tallPage(page: Page) {
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '3000px';
    document.body.append(spacer);
    window.scrollTo(0, 40);
  });
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(40);
}

/**
 * Scrolls down the way a user would, from (x, y): a finger dragging 300 px up in Chromium (CDP
 * touch events; its touch scroll gesture doesn't scroll under emulation), the mouse wheel in
 * Firefox. Playwright has neither for mobile WebKit: returns false.
 */
async function userScroll(page: Page, browserName: string, x: number, y: number) {
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: dy === undefined ? [] : [{ x, y: y - dy }],
      });
    await touch('touchStart', 0);
    for (let dy = 30; dy <= 300; dy += 30) {
      await touch('touchMove', dy);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd');
    await cdp.detach();
  } else if (browserName === 'firefox') {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 300);
  } else return false;
  await page.waitForTimeout(300);
  return true;
}
const openButtonTop = (page: Page) =>
  player(page)
    .getByRole('button', { name: 'Open demo' })
    .evaluate(
      (b) => b.getBoundingClientRect().top - b.closest('.mcard')!.getBoundingClientRect().top,
    );

/** Taps Open demo and waits for the app inside the overlay. */
async function openDemo(page: Page) {
  await player(page).getByRole('button', { name: 'Open demo' }).tap();
  await expect(overlay(page)).toBeVisible();
  await expect(app(page).locator('h1')).toHaveText('Tapframe Fixture', { timeout: 10_000 });
}

test('the poster card with Open demo replaces the frame', async ({ page }) => {
  await open(page, 'controls=restart,back');
  await expect(player(page).locator('.mcard')).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Open demo' })).toBeVisible();
  await expect(player(page).locator('.stage')).toBeHidden();
  await expect(player(page).locator('[part=controls]')).toBeHidden();
  await expect(overlay(page)).toBeHidden();
  expect(await page.locator('#p0 iframe').count()).toBe(0);
});

test('Open demo: a named full-screen modal with the app at the viewport size, scroll locked, close focused', async ({
  page,
  browserName,
}) => {
  await open(page);
  // An empty full-width banner above the player (the host page is a flex row), grown below.
  await page.evaluate(() => {
    const banner = document.createElement('div');
    banner.id = 'banner';
    banner.style.flex = '0 0 100%';
    document.body.style.flexWrap = 'wrap';
    document.body.prepend(banner);
  });
  await tallPage(page);
  await openDemo(page);
  const dialog = page.getByRole('dialog', { name: 'Tapframe Fixture demo' });
  await expect(dialog).toBeVisible();
  expect(await overlay(page).evaluate((d) => d.matches(':modal'))).toBe(true);
  await expect(player(page).getByRole('button', { name: 'Close demo' })).toBeFocused();

  // Created inside the overlay, at the viewport size, with no frame around it.
  const iframe = player(page).locator('iframe');
  expect(await iframe.evaluate((f) => f.parentElement!.closest('dialog') !== null)).toBe(true);
  const vp = page.viewportSize()!;
  expect(await iframe.boundingBox()).toEqual({ x: 0, y: 0, width: vp.width, height: vp.height });
  await expect(iframe).toHaveAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-popups allow-forms',
  );

  // Page scroll is locked explicitly (not only by the modal): the page didn't move while the app
  // loaded, a swipe over the app doesn't scroll it, and nor does the page growing behind the
  // overlay (scroll anchoring off). Page scripts can still scroll; the lock is for the user.
  expect(await htmlOverflow(page)).toBe('hidden');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowAnchor)).toBe(
    'none',
  );
  expect(await page.evaluate(() => scrollY)).toBe(40);
  await userScroll(page, browserName, vp.width / 2, vp.height / 2);
  expect(await page.evaluate(() => scrollY)).toBe(40);
  await page.evaluate(() => (document.getElementById('banner')!.style.height = '200px'));
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(40);
});

test('the app works in the overlay: touch input, system UI drawn over it, haptics', async ({
  page,
}) => {
  await open(page);
  await openDemo(page);
  await app(page).locator('#toast').tap();
  await expect(overlay(page).locator('.toast')).toHaveText('Saved');
  await app(page).locator('#share').tap();
  const sheet = overlay(page).getByRole('dialog', { name: 'Share' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).tap();
  await expect(app(page).locator('#result')).toHaveText('dismissed');
  await overlay(page).evaluate((d) => {
    const screen = d.querySelector('.oscreen')!;
    new MutationObserver(() => {
      if (screen.classList.contains('shaking'))
        (window as unknown as { __shook?: boolean }).__shook = true;
    }).observe(screen, { attributes: true });
  });
  await app(page).locator('#haptics').tap();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shook?: boolean }).__shook))
    .toBe(true);
});

test('the close button (keyboard): one end with reason user, scroll restored, focus back on Open demo', async ({
  page,
  browserName,
}) => {
  await open(page);
  await tallPage(page);
  const before = await htmlOverflow(page);
  const buttonTop = await openButtonTop(page);
  await openDemo(page);
  await expect(player(page).getByRole('button', { name: 'Close demo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(overlay(page)).toBeHidden();
  expect(await page.locator('#p0 iframe').count()).toBe(0);
  await expect(player(page).getByRole('button', { name: 'Open demo' })).toBeFocused();
  expect(await htmlOverflow(page)).toBe(before);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowAnchor)).toBe(
    'auto',
  );
  expect(await page.evaluate(() => scrollY)).toBe(40);
  // The app's name is now on the card, which doesn't move the Open demo button.
  await expect(player(page).locator('.mcard .name')).toHaveText('Tapframe Fixture');
  expect(await openButtonTop(page)).toBe(buttonTop);
  await page.waitForTimeout(300); // the dialog's close event comes later; it must not end again
  expect((await ends(page)).map((e) => e.detail!.reason)).toEqual(['user']);
  // The user can scroll again (and the gesture used above does scroll an unlocked page).
  const vp = page.viewportSize()!;
  if (await userScroll(page, browserName, vp.width / 2, vp.height - 100))
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
  else {
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(300);
  }
});

test('Esc closes the overlay like the close button; tapping close does too', async ({ page }) => {
  await open(page);
  await openDemo(page);
  await page.keyboard.press('Escape');
  await expect(overlay(page)).toBeHidden();
  await page.waitForTimeout(300);
  expect((await ends(page)).map((e) => e.detail!.reason)).toEqual(['user']);

  await openDemo(page);
  await player(page).getByRole('button', { name: 'Close demo' }).tap();
  await expect(overlay(page)).toBeHidden();
  await page.waitForTimeout(300);
  expect((await ends(page)).map((e) => e.detail!.reason)).toEqual(['user', 'user']);
});

test('rotating keeps the same iframe: resized in place, not reloaded; the frame only after closing (M3.1-a)', async ({
  page,
}) => {
  await open(page);
  await openDemo(page);
  const frame = page.frames().find((f) => f.url().includes('/app/'))!;
  await frame.evaluate(() => ((window as unknown as { __mark: number }).__mark = 1));
  await page.setViewportSize({ width: 664, height: 390 }); // landscape: wider than 600 px
  const iframe = player(page).locator('iframe');
  await expect.poll(() => iframe.boundingBox()).toEqual({ x: 0, y: 0, width: 664, height: 390 });
  await expect(overlay(page)).toBeVisible();
  expect(await frame.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(1);
  expect(await page.locator('#p0 iframe').count()).toBe(1);
  await page.keyboard.press('Escape');
  await expect(player(page).locator('.stage')).toBeVisible(); // idle again, now wide: the frame
  await expect(player(page).locator('.mcard')).toBeHidden();
});

test('the session timer: "Demo ended" in the overlay, then closing ends nothing more', async ({
  page,
}) => {
  await open(page, 'sessionMs=3000');
  await openDemo(page);
  const card = overlay(page).locator('.card');
  await expect(card).toContainText('Demo ended', { timeout: 6000 });
  await expect(card.getByRole('button', { name: 'Restart' })).toBeVisible();
  expect(await page.locator('#p0 iframe').count()).toBe(0);
  await player(page).getByRole('button', { name: 'Close demo' }).tap();
  await expect(overlay(page)).toBeHidden();
  await page.waitForTimeout(300);
  expect((await ends(page)).map((e) => e.detail!.reason)).toEqual(['timeout']);
  expect(await htmlOverflow(page)).not.toBe('hidden');
});
