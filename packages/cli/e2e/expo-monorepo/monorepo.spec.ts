/// <reference lib="dom" />
// M3.3 monorepo E2E (acceptance: "a fixture inside a pnpm/yarn workspace builds and plays"):
// fixtures/expo-monorepo/apps/demo, whose dependencies are hoisted to the workspace root's
// node_modules, built with the CLI, served by `tapframe preview` and played in the playground.
import { expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };

const open = (page: Page) => page.goto('http://localhost:4280/');
const player = (page: Page) => page.locator('#p0');
const app = (page: Page) => page.frameLocator('#p0 iframe');
const title = (page: Page) =>
  app(page).getByText('Tapframe Monorepo Fixture', { exact: true }).first();
const events = (page: Page, type: string) =>
  page.evaluate(
    (t) => (window as unknown as { __events: PlayerEvent[] }).__events.filter((e) => e.type === t),
    type,
  );

/** Clicks play and waits for the fixture's home screen. */
async function play(page: Page, timeout = 15_000) {
  await player(page).locator('.play').click();
  await expect(title(page)).toBeVisible({ timeout });
}

test.use({ testIdAttribute: 'data-testid' });

// Warm-up, as in e2e/expo (DECISIONS M1.13-a): Firefox's first Cache Storage write and service
// worker start in a newly launched browser.
test.beforeAll(async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  await open(page);
  await play(page, 30_000);
  await context.close();
});

test('Loads: the home screen is visible within 5 s of the click', async ({ page }) => {
  await open(page);
  await play(page, 5_000);
});

test('Workspace package: the string from packages/greeting is shown', async ({ page }) => {
  await open(page);
  await play(page);
  await expect(app(page).getByTestId('greeting')).toHaveText('Hello from the workspace package');
});

test('Shim from the hoisted node_modules: Haptics shakes the stage', async ({ page }) => {
  await open(page);
  await play(page);
  const stage = player(page).locator('.stage');
  await stage.evaluate((el) => {
    const w = window as unknown as { __shook?: boolean };
    new MutationObserver(() => {
      if (el.classList.contains('shaking')) w.__shook = true;
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  await app(page).getByTestId('btn-Haptics').click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shook?: boolean }).__shook))
    .toBe(true);
  await expect(app(page).getByTestId('result')).toHaveText('Haptics: done');
});

test('Storage (AsyncStorage shim): the counter resets to the seed value on restart', async ({
  page,
}) => {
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
  await expect(app(page).getByTestId('counter')).toHaveText('Count: 3');
});
