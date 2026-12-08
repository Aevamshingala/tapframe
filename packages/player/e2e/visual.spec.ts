// M1.13 visual tests (spec › Visual tests): `toHaveScreenshot` of the player chrome only (frame,
// status bar, sheets, banners) for each device and look, with the iframe replaced by a solid colour.
// Chromium only; baselines are rendered on Windows (`*-chromium-win32.png`), like the CI job.
import { expect, test, type Page } from '@playwright/test';

const DEVICES = ['pixel-8', 'galaxy-s24', 'iphone-16', 'iphone-se'] as const;
const LOOKS = { android: '/.out/demo.tapframe', ios: '/.out/ios.tapframe' } as const;
type Look = keyof typeof LOOKS;

// Added to the player's shadow root (the screenshot `style` option doesn't reach it): the app
// frame is hidden and its area painted one flat colour.
const HIDE_APP = '.viewport { background: #9ca3af; } .viewport iframe { visibility: hidden; }';

test.skip(({ browserName }) => browserName !== 'chromium', 'Visual baselines are Chromium only');
test.use({ viewport: { width: 1280, height: 1100 } });

const player = (page: Page) => page.locator('#p0');
const app = (page: Page) => page.frameLocator('#p0 iframe');

/** Opens one player at scale 1 with the clock fixed at 09:41, and plays it. */
async function open(page: Page, look: Look, device: string) {
  // Date is fixed in every frame; timers keep running, so the runtime boots as usual.
  await page.clock.setFixedTime(new Date('2026-11-27T09:41:00'));
  await page.goto(
    `http://localhost:4280/pages/players.html?src=${LOOKS[look]}&device=${device}&look=${look}&scale=1`,
  );
  await player(page).locator('.play').click();
  await expect(app(page).locator('h1')).toHaveText('Tapframe Fixture', { timeout: 10_000 });
  await expect(player(page).locator('.clock')).toHaveText('09:41');
}

async function shot(page: Page, name: string) {
  await player(page).evaluate((p, css) => {
    const style = document.createElement('style');
    style.textContent = css;
    p.shadowRoot!.append(style);
  }, HIDE_APP);
  await expect(player(page).locator('.stage')).toHaveScreenshot(`${name}.png`);
}

for (const look of Object.keys(LOOKS) as Look[]) {
  for (const device of DEVICES) {
    test(`chrome: ${device}, ${look} look`, async ({ page }) => {
      await open(page, look, device);
      await shot(page, `chrome-${device}-${look}`);
    });
  }

  // Overlays are drawn per look; one device per look is enough (the layer scales with the screen).
  const device = look === 'ios' ? 'iphone-16' : 'pixel-8';
  const overlays: { name: string; button: string; ready: (page: Page) => Promise<void> }[] = [
    {
      name: 'share-sheet',
      button: '#share',
      ready: (page) => expect(player(page).getByRole('dialog', { name: 'Share' })).toBeVisible(),
    },
    {
      name: 'purchase-sheet',
      button: '#buy',
      ready: (page) =>
        expect(player(page).getByRole('button', { name: 'Buy', exact: true })).toBeVisible(),
    },
    {
      name: 'biometric-dialog',
      button: '#bio',
      ready: (page) =>
        expect(
          player(page).getByRole('dialog', { name: look === 'ios' ? 'Face ID' : 'Fingerprint' }),
        ).toBeVisible(),
    },
    {
      name: 'banner',
      button: '#notify',
      ready: (page) => expect(player(page).locator('.banner.in')).toBeVisible(),
    },
    {
      name: 'toast',
      button: '#toast',
      ready: (page) => expect(player(page).locator('.toast')).toBeVisible(),
    },
  ];
  for (const overlay of overlays) {
    test(`${overlay.name}: ${look} look (${device})`, async ({ page }) => {
      await open(page, look, device);
      await app(page).locator(overlay.button).click();
      await overlay.ready(page);
      await shot(page, `${overlay.name}-${look}`);
    });
  }
}
