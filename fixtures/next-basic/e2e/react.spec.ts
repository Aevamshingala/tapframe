// M3.4 E2E: <Tapframe> from @tapframe/react in a Next.js App Router app (spec › @tapframe/react),
// in `next dev` and `next start`, in Chromium, Firefox and WebKit. Acceptance: renders with no
// hydration warnings; events mapped; listeners removed on unmount.
import { expect, test, type Page } from '@playwright/test';

const RUNTIME = 'http://localhost:4291';

/**
 * Firefox's own engine notices, logged as warnings whatever the page does (seen in the runtime
 * frames and on plain pages); they are not React, Next.js or Tapframe messages.
 */
const BROWSER_NOTICES = [
  /^\[JavaScript Warning: "Layout was forced before the page was fully loaded\./,
  /^\[JavaScript Warning: "The execution of microtasks on this page was reordered to avoid unsafe execution\."/,
];

/** Console errors and warnings from any frame, and uncaught errors: the page must have none. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (m.type() === 'warning' && BROWSER_NOTICES.some((re) => re.test(m.text()))) return;
    problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  return problems;
}

const player = (page: Page) => page.locator('tap-frame');
const app = (page: Page) => page.frameLocator('tap-frame iframe');
const events = (page: Page) => page.locator('#events li');
const runtimeFrames = (page: Page) =>
  page.frames().filter((f) => f.url().startsWith(`${RUNTIME}/`)).length;

/** Opens a page and waits for the player, which <Tapframe> imports in an effect after hydration. */
async function open(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => customElements.get('tap-frame') !== undefined);
}

/** Clicks the poster's play button and waits until the demo app is on screen. */
async function play(page: Page) {
  await player(page).getByRole('button', { name: 'Play demo' }).click();
  await expect(app(page).locator('h1')).toHaveText('Tapframe Fixture', { timeout: 10_000 });
}

test('the server renders <tap-frame> with the props as attributes', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain(
    `<tap-frame class="demo" style="max-width:360px" src="/demo.tapframe" controls="restart,back" runtime-origin="${RUNTIME}"></tap-frame>`,
  );
  const plain = await (await request.get('/plain')).text();
  expect(plain).toContain(
    `<tap-frame style="max-width:360px" src="/demo.tapframe" runtime-origin="${RUNTIME}"></tap-frame>`,
  );
});

test('hydrates without warnings, plays, and calls onReady, onStart, onScreen and onEnd', async ({
  page,
}) => {
  const problems = watch(page);
  await open(page);
  await expect(player(page)).toHaveAttribute('class', 'demo');
  await play(page);
  // Once each: React's strict mode runs effects twice in dev, the first listeners must be gone.
  await expect(events(page)).toHaveText(['ready', 'start', 'screen /']);
  await app(page).locator('#details').click();
  await expect(events(page).last()).toHaveText('screen /details');
  // The ref is the element: "Stop demo" calls ref.current.stop().
  await page.getByRole('button', { name: 'Stop demo' }).click();
  await expect(events(page).last()).toHaveText('end user');
  await expect(player(page).locator('iframe')).toHaveCount(0);
  expect(await player(page).evaluate((el) => (el as unknown as { state: string }).state)).toBe(
    'idle',
  );
  expect(problems).toEqual([]);
});

test('unmounting removes the element, the demo and the listeners', async ({ page }) => {
  const problems = watch(page);
  await open(page);
  await play(page);
  const old = await player(page).elementHandle();
  const before = await events(page).count();

  await page.getByRole('button', { name: 'Hide demo' }).click();
  await expect(player(page)).toHaveCount(0);
  await expect.poll(() => runtimeFrames(page)).toBe(0);
  // Events on the removed element no longer reach the callbacks.
  await old!.evaluate((el) => {
    for (const [type, detail] of [
      ['ready', {}],
      ['start', {}],
      ['screen', { path: '/gone' }],
      ['end', { reason: 'user', seconds: 1 }],
      ['error', { code: 'integrity', message: 'gone' }],
    ] as const)
      el.dispatchEvent(new CustomEvent(type, { detail }));
  });
  expect(await old!.evaluate((el) => el.isConnected)).toBe(false);

  // Mounting again gives a new element with working callbacks, and the old ones stay silent.
  await page.getByRole('button', { name: 'Show demo' }).click();
  await expect(player(page)).toHaveCount(1);
  await expect(events(page)).toHaveCount(before);
  await play(page);
  await expect(events(page)).toHaveText([
    'ready',
    'start',
    'screen /',
    'ready',
    'start',
    'screen /',
  ]);
  expect(problems).toEqual([]);
});

test('navigating away removes the demo; a server component renders <Tapframe> too', async ({
  page,
}) => {
  const problems = watch(page);
  await open(page);
  await play(page);
  await page.getByRole('link', { name: 'Plain page' }).click();
  await expect(page.getByRole('heading', { name: 'Plain page' })).toBeVisible();
  await expect(page.locator('#events')).toHaveCount(0);
  await expect.poll(() => runtimeFrames(page)).toBe(0);
  await expect(player(page)).toHaveCount(1);
  await play(page);
  expect(problems).toEqual([]);
});

test('the server component page hydrates without warnings and plays', async ({ page }) => {
  const problems = watch(page);
  await open(page, '/plain');
  await play(page);
  expect(problems).toEqual([]);
});
