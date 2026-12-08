/// <reference lib="dom" />
// Phase 1 acceptance (M3.7, spec › Milestone 3): the plain local page in this folder plays the Expo
// sample (examples/expo-sample) and the Flutter sample (examples/flutter-sample) side by side, with
// `tapframe serve-runtime` as the runtime origin, and every shim the samples use does what the spec
// says. Functionality only: first-load timing is the fixture suites' job (packages/cli/e2e).
//
// Expo widgets are found by testID (data-testid on web). Flutter draws to a canvas, so the Flutter
// sample keeps its semantics tree on and tags widgets with Semantics(identifier:), which Flutter
// writes as the flt-semantics-identifier attribute.
import { expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };
type Demo = 'expo' | 'flutter';

const PAGE = 'http://localhost:5173/';
/** Hosts the page may talk to: the page itself and the runtime origin. */
const LOCAL = /^localhost:(5173|4281)$/;
const PLAY_TIMEOUT = 45_000;

const player = (page: Page, id: Demo) => page.locator(`#${id}`);
const app = (page: Page, id: Demo) => page.frameLocator(`#${id} iframe`);
const events = (page: Page, type: string, id: Demo) =>
  page.evaluate(
    ([t, p]) =>
      (window as unknown as { __events: PlayerEvent[] }).__events.filter(
        (e) => e.type === t && e.player === p,
      ),
    [type, id] as const,
  );

/** Blocks and records every request that would leave the machine. */
async function guardNetwork(page: Page) {
  const external: string[] = [];
  await page.context().route(
    (url) => url.protocol.startsWith('http') && !LOCAL.test(url.host),
    (route) => {
      external.push(route.request().url());
      return route.abort();
    },
  );
  return external;
}

/** Records whether the stage gets the `shaking` class (it stays on for only 200 ms). */
async function watchShake(page: Page, id: Demo) {
  await player(page, id)
    .locator('.stage')
    .evaluate((el) => {
      const w = window as unknown as { __shook?: boolean };
      w.__shook = false;
      new MutationObserver(() => {
        if (el.classList.contains('shaking')) w.__shook = true;
      }).observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  return () => page.evaluate(() => (window as unknown as { __shook?: boolean }).__shook);
}

async function restart(page: Page, id: Demo) {
  const before = (await events(page, 'start', id)).length;
  await player(page, id).getByRole('button', { name: 'Restart demo' }).click();
  await expect
    .poll(async () => (await events(page, 'start', id)).length, { timeout: PLAY_TIMEOUT })
    .toBe(before + 1);
}

test('The page shows both phones; both demos play side by side', async ({ page }) => {
  const external = await guardNetwork(page);
  await page.goto(PAGE);
  await expect(page.locator('.notice:visible')).toHaveCount(0);
  await player(page, 'expo').locator('.play').click();
  await player(page, 'flutter').locator('.play').click();
  await expect(app(page, 'expo').getByTestId('title')).toHaveText('My plants', {
    timeout: PLAY_TIMEOUT,
  });
  await expect(app(page, 'flutter').locator('[flt-semantics-identifier="title"]')).toHaveText(
    'Trail Log',
    { timeout: PLAY_TIMEOUT },
  );
  expect(external).toEqual([]);
});

test.describe('Expo sample (Leaf Log)', () => {
  test.use({ testIdAttribute: 'data-testid' });

  async function play(page: Page) {
    await page.goto(PAGE);
    await player(page, 'expo').locator('.play').click();
    await expect(app(page, 'expo').getByTestId('title')).toHaveText('My plants', {
      timeout: PLAY_TIMEOUT,
    });
  }
  const ui = (page: Page) => app(page, 'expo');
  const openFern = async (page: Page) => {
    await ui(page).getByTestId('plant-fern').click();
    await expect(ui(page).getByTestId('plant-name')).toHaveText('Fern');
  };

  test('Network replay: the recorded tip is shown; no request leaves the machine', async ({
    page,
  }) => {
    const external = await guardNetwork(page);
    await play(page);
    await expect(ui(page).getByTestId('tip')).toHaveText(
      'Water when the top 2 cm of soil feel dry, then empty the saucer.',
    );
    expect(external).toEqual([]);
  });

  test('Storage: seeded plants; watering persists across screens; restart resets', async ({
    page,
  }) => {
    await play(page);
    await expect(ui(page).getByTestId('count')).toHaveText('3 plants');
    await expect(ui(page).getByTestId('watered-fern')).toContainText('Watered 2026-12-01');
    await openFern(page);
    // Haptics: watering plays a success haptic, which shakes the stage.
    const shook = await watchShake(page, 'expo');
    await ui(page).getByTestId('btn-water').click();
    await expect(ui(page).getByTestId('status')).toHaveText('Watered Fern');
    await expect(ui(page).getByTestId('watered')).toHaveText('Watered today');
    await expect.poll(shook).toBe(true);
    await player(page, 'expo').getByRole('button', { name: 'Back', exact: true }).click();
    await expect(ui(page).getByTestId('watered-fern')).toContainText('Watered today');
    await restart(page, 'expo');
    await expect(ui(page).getByTestId('watered-fern')).toContainText('Watered 2026-12-01', {
      timeout: PLAY_TIMEOUT,
    });
  });

  test('Camera: the sample photo is shown with its size', async ({ page }) => {
    await play(page);
    await openFern(page);
    await ui(page).getByTestId('btn-photo').click();
    await expect(ui(page).getByTestId('status')).toHaveText('Photo saved (1080×1440)');
    await expect(ui(page).getByTestId('photo')).toBeVisible();
  });

  test('Notifications: the reminder fires after its delay as a banner', async ({ page }) => {
    await play(page);
    await openFern(page);
    await ui(page).getByTestId('btn-remind').click();
    await expect(ui(page).getByTestId('status')).toHaveText('Reminder set for Fern');
    const banner = player(page, 'expo').locator('.banner');
    await expect(banner).toContainText('Leaf Log', { timeout: 10_000 });
    await expect(banner).toContainText('Time to water your Fern');
  });

  test('Share: the player’s share sheet opens; Close closes it', async ({ page }) => {
    await play(page);
    await openFern(page);
    await ui(page).getByTestId('btn-share').click();
    const sheet = player(page, 'expo').getByRole('dialog', { name: 'Share' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Share Fern');
    await expect(sheet).toContainText('https://leaflog.sample.test/plants/fern');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(ui(page).getByTestId('status')).toHaveText('Share sheet closed');
  });

  test('Location: the configured demo position; the new plant is stored', async ({ page }) => {
    await play(page);
    await ui(page).getByTestId('add-plant').click();
    await ui(page).getByTestId('input-name').fill('Kitchen mint');
    await ui(page).getByTestId('btn-locate').click();
    await expect(ui(page).getByTestId('location')).toHaveText('Location: 52.0907, 5.1214');
    // The status bar's location icon shows for a moment after a one-off read.
    await expect(player(page, 'expo').locator('.loc')).toHaveClass(/\bon\b/);
    await ui(page).getByTestId('btn-save').click();
    await expect(ui(page).getByTestId('count')).toHaveText('4 plants');
    await expect(ui(page).getByTestId('plant-kitchen-mint')).toContainText('Kitchen mint');
  });
});

test.describe('Flutter sample (Trail Log)', () => {
  test.use({ testIdAttribute: 'flt-semantics-identifier' });

  async function play(page: Page) {
    await page.goto(PAGE);
    await player(page, 'flutter').locator('.play').click();
    await expect(ui(page).getByTestId('title')).toHaveText('Trail Log', {
      timeout: PLAY_TIMEOUT,
    });
  }
  const ui = (page: Page) => app(page, 'flutter');

  test('Network replay: the recorded conditions are shown; no request leaves the machine', async ({
    page,
  }) => {
    const external = await guardNetwork(page);
    await play(page);
    await expect(ui(page).getByTestId('conditions')).toHaveText(
      'Dry paths and a light west wind. Sunset at 16:42.',
    );
    expect(external).toEqual([]);
  });

  test('Location, camera and storage: a new spot is saved; restart resets to the seed', async ({
    page,
  }) => {
    await play(page);
    await expect(ui(page).getByTestId('spot-count')).toHaveText('2 saved spots');
    await ui(page).getByTestId('new-spot').click();
    await ui(page).getByTestId('btn-locate').click();
    await expect(ui(page).getByTestId('location')).toHaveText('Location: 46.5547, 7.9806');
    await expect(player(page, 'flutter').locator('.loc')).toHaveClass(/\bon\b/);
    await ui(page).getByTestId('btn-photo').click();
    await expect(ui(page).getByTestId('photo-size')).toHaveText('Photo: 1080x1440');
    await ui(page).getByTestId('btn-save').click();
    await expect(ui(page).getByTestId('spot-count')).toHaveText('3 saved spots');
    await expect(ui(page).getByTestId('status')).toHaveText('Spot saved');
    await expect(ui(page).getByTestId('spot-2')).toContainText('Old oak by the bridge');
    await expect(ui(page).getByTestId('spot-details-2')).toHaveText('With photo · 46.5547, 7.9806');
    await restart(page, 'flutter');
    await expect(ui(page).getByTestId('spot-count')).toHaveText('2 saved spots', {
      timeout: PLAY_TIMEOUT,
    });
  });

  test('Share: the player’s share sheet opens; Close closes it', async ({ page }) => {
    await play(page);
    await ui(page).getByTestId('share-0').click();
    const sheet = player(page, 'flutter').getByRole('dialog', { name: 'Share' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Share Lookout above the lake');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(ui(page).getByTestId('status')).toHaveText('Share closed');
  });
});
