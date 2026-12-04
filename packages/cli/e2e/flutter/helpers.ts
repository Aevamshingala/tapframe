/// <reference lib="dom" />
// Shared helpers for the Flutter E2E files. Flutter draws to a canvas, so the fixture keeps its
// semantics tree on and the tests find widgets by `Semantics(identifier:)`, which Flutter writes as
// the `flt-semantics-identifier` attribute (each file sets it as Playwright's test id attribute).
import { expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };

export const TEST_ID_ATTRIBUTE = 'flt-semantics-identifier';

export const open = (page: Page, query = '') => page.goto(`http://localhost:4280/?${query}`);
export const player = (page: Page, id = 'p0') => page.locator(`#${id}`);
export const app = (page: Page, id = 'p0') => page.frameLocator(`#${id} iframe`);
export const title = (page: Page, id = 'p0') => app(page, id).getByTestId('title');
export const result = (page: Page, id = 'p0') => app(page, id).getByTestId('result');
export const tap = (page: Page, testId: string, id = 'p0') =>
  app(page, id).getByTestId(testId).click();
export const events = (page: Page, type: string) =>
  page.evaluate(
    (t) => (window as unknown as { __events: PlayerEvent[] }).__events.filter((e) => e.type === t),
    type,
  );

/** Clicks play and waits for the fixture's home screen. */
export async function play(page: Page, id = 'p0', timeout = 15_000) {
  await player(page, id).locator('.play').click();
  await expect(title(page, id)).toHaveText('Tapframe Fixture', { timeout });
}

/**
 * Warm-up, as in the Expo suite (DECISIONS M1.13-a): a newly launched browser pays a one-off cost
 * for its first Cache Storage write and service worker start. Call at the top of a file.
 */
export function warmUp() {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    await open(page);
    await play(page, 'p0', 60_000);
    await context.close();
  });
}
