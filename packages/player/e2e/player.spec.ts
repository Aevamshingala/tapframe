// M1.5 player E2E: <tap-frame> with the real runtime, in Chromium, Firefox and WebKit.
import { expect, test, type Page } from '@playwright/test';

type PlayerEvent = { player: string; type: string; detail: Record<string, unknown> | null };

const open = (page: Page, query = '') =>
  page.goto(`http://localhost:4280/pages/players.html?${query}`);
const player = (page: Page, id = 'p0') => page.locator(`#${id}`);
const app = (page: Page, id = 'p0') => page.frameLocator(`#${id} iframe`);
const events = (page: Page, type?: string) =>
  page.evaluate(
    (t) =>
      (window as unknown as { __events: PlayerEvent[] }).__events.filter((e) => !t || e.type === t),
    type,
  );

/** Clicks play and waits until the demo app is on screen. */
async function play(page: Page, id = 'p0') {
  await player(page, id).locator('.play').click();
  await expect(app(page, id).locator('h1')).toHaveText('Tapframe Fixture', { timeout: 5000 });
  await expect
    .poll(async () => (await events(page, 'start')).some((e) => e.player === id))
    .toBe(true);
}

test('the sample file plays in the playground', async ({ page }) => {
  await page.goto('http://localhost:4280/index.html?src=/.out/demo.tapframe');
  await expect(page.locator('#notice')).toBeHidden();
  await page.locator('tap-frame').locator('.play').click();
  await expect(page.frameLocator('tap-frame iframe').locator('h1')).toHaveText('Tapframe Fixture', {
    timeout: 5000,
  });
  expect(
    await page.locator('tap-frame').evaluate((p) => (p as unknown as { state: string }).state),
  ).toBe('running');
});

test('lifecycle: poster, ready + start events, the app’s first screen, status bar from the manifest', async ({
  page,
}) => {
  await open(page);
  await expect(player(page).locator('[part=poster]')).toBeVisible();
  expect(await page.locator('#p0 iframe').count()).toBe(0); // nothing created before play
  await play(page);
  expect((await events(page)).map((e) => e.type).slice(0, 3)).toEqual(['ready', 'start', 'screen']);
  expect((await events(page, 'screen'))[0]!.detail).toEqual({ path: '/' });
  await expect(player(page).locator('[part=poster]')).toBeHidden();
  await expect(player(page).locator('.status')).toHaveCSS('background-color', 'rgb(30, 58, 138)');
  await expect(player(page).locator('.clock')).toHaveText(/^\d\d:\d\d$/);
  const iframe = player(page).locator('iframe');
  await expect(iframe).toHaveAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-popups allow-forms',
  );
  await expect(iframe).toHaveAttribute('title', 'Tapframe demo');
  expect(await iframe.getAttribute('allow')).toBeNull(); // no webcam option, no camera
});

test('allow="camera" when the manifest enables the webcam option, read before the iframe exists', async ({
  page,
}) => {
  await open(page, 'src=/.out/webcam.tapframe');
  await play(page);
  await expect(player(page).locator('iframe')).toHaveAttribute('allow', 'camera');
});

test('nav=three-button: a taller Android nav bar whose back and home drive the app', async ({
  page,
}) => {
  await open(page, 'nav=three-button');
  await play(page);
  const p = player(page);
  const a = app(page);
  expect(
    await p.locator('.screen .viewport').evaluate((v) => (v as HTMLElement).style.height),
  ).toBe(`${915 - 24 - 48}px`);
  await expect(p.locator('.pill')).toBeHidden();
  await a.locator('#details').click();
  await expect(a.locator('#screen')).toHaveText('/details');
  await p.locator('.nav').getByRole('button', { name: 'Back' }).click();
  await expect(a.locator('#screen')).toHaveText('/');
  await a.locator('#details').click();
  await p.locator('.nav').getByRole('button', { name: 'Home' }).click();
  await expect(a.locator('#screen')).toHaveText('/');
});

test('acts out haptics, notification, toast, location and camera', async ({ page }) => {
  await open(page);
  await play(page);
  const a = app(page);
  const p = player(page);

  await a.locator('#haptics').click();
  await expect(p.locator('.stage')).toHaveClass(/shaking/);

  await a.locator('#notify').click();
  await expect(p.locator('.banner')).toContainText('Tapframe Fixture');
  await expect(p.locator('.banner')).toContainText('Hello from the demo');

  await a.locator('#toast').click();
  await expect(p.locator('.toast')).toHaveText('Saved');

  await a.locator('#loc').click();
  await expect(p.locator('.loc')).toHaveClass(/on/);

  await a.locator('#camera').click();
  await expect(a.locator('#result')).toHaveText('camera true');
});

test('sheets and dialogs reply to the app: share, purchase, biometric', async ({ page }) => {
  await open(page);
  await play(page);
  const a = app(page);
  const p = player(page);

  await a.locator('#share').click();
  await p.locator('.sheet').getByRole('button', { name: 'Close' }).click();
  await expect(a.locator('#result')).toHaveText('dismissed');
  await a.locator('#share').click();
  await p.locator('.sheet').getByRole('button', { name: 'Copy link' }).click();
  await expect(a.locator('#result')).toHaveText('shared');

  await a.locator('#buy').click();
  await expect(p.locator('.sheet')).toContainText('$4.99');
  await p.locator('.sheet').getByRole('button', { name: 'Buy' }).click();
  await expect(a.locator('#result')).toHaveText('purchased', { timeout: 5000 });
  await expect(p.locator('.sheet')).toHaveCount(0);

  await a.locator('#bio').click();
  await p.locator('.dialog .bio').click();
  await expect(a.locator('#result')).toHaveText('true');
});

test('routing: screen events for both screens, and the back control', async ({ page }) => {
  await open(page);
  await play(page);
  await app(page).locator('#details').click();
  await expect(app(page).locator('#screen')).toHaveText('/details');
  await player(page).getByRole('button', { name: 'Back' }).click();
  await expect(app(page).locator('#screen')).toHaveText('/');
  await expect
    .poll(async () => (await events(page, 'screen')).map((e) => e.detail!.path))
    .toEqual(['/', '/details', '/']);
});

test('an excluded route shows the toast and stays on the previous screen', async ({ page }) => {
  await open(page);
  await play(page);
  await app(page).locator('#delete').click();
  await expect(player(page).locator('.toast')).toHaveText('Not available in this demo');
  await expect(app(page).locator('#screen')).toHaveText('/');
});

test('restart resets storage to the seed (new session)', async ({ page }) => {
  await open(page);
  await play(page);
  const a = app(page);
  await expect(a.locator('#count')).toHaveText('3');
  await a.locator('#counter').click();
  await a.locator('#counter').click();
  await expect(a.locator('#count')).toHaveText('5');
  await player(page).getByRole('button', { name: 'Restart demo' }).click();
  await expect.poll(async () => (await events(page, 'start')).length).toBe(2);
  await expect(a.locator('#count')).toHaveText('3');
});

test('the session timer ends the demo (test hook)', async ({ page }) => {
  await open(page, 'sessionMs=3000');
  await play(page);
  await expect(player(page).locator('.screen .card')).toContainText('Demo ended', {
    timeout: 6000,
  });
  await expect(player(page).locator('iframe')).toHaveCount(0);
  const end = (await events(page, 'end'))[0]!;
  expect(end.detail).toMatchObject({ reason: 'timeout' });
  expect(await player(page).evaluate((p) => (p as unknown as { state: string }).state)).toBe(
    'ended',
  );
  await player(page).locator('.screen .card').getByRole('button', { name: 'Restart' }).click();
  await expect(app(page).locator('h1')).toHaveText('Tapframe Fixture');
});

test('two players on one page keep their own state', async ({ page }) => {
  await open(page, 'count=2');
  await play(page, 'p0');
  await play(page, 'p1');
  await app(page, 'p0').locator('#counter').click();
  await expect(app(page, 'p0').locator('#count')).toHaveText('4');
  await expect(app(page, 'p1').locator('#count')).toHaveText('3');
  await app(page, 'p1').locator('#haptics').click();
  await expect(player(page, 'p1').locator('.stage')).toHaveClass(/shaking/);
  await expect(player(page, 'p0').locator('.stage')).not.toHaveClass(/shaking/);
});

test('rotate, device menu and setDevice resize in place without reloading the app', async ({
  page,
}) => {
  await open(page, 'controls=restart,back,rotate,device');
  await play(page);
  await app(page).locator('#counter').click();
  await expect(app(page).locator('#count')).toHaveText('4');
  const viewport = player(page).locator('.screen .viewport');
  const size = () =>
    viewport.evaluate((v) => [(v as HTMLElement).style.width, (v as HTMLElement).style.height]);
  expect(await size()).toEqual(['412px', '875px']);

  await player(page).getByRole('button', { name: 'Rotate' }).click();
  expect(await size()).toEqual(['875px', '412px']);
  await player(page).getByRole('button', { name: 'Change device' }).click();
  await player(page).getByRole('menuitemradio', { name: 'iphone-16' }).click();
  expect(await size()).toEqual([`${852 - 54 - 34}px`, '393px']);
  await player(page).evaluate((p) =>
    (p as unknown as { setDevice(k: string): void }).setDevice('galaxy-s24'),
  );
  expect(await size()).toEqual([`${780 - 24 - 16}px`, '360px']);

  await expect(app(page).locator('#count')).toHaveText('4'); // same app session
  expect((await events(page, 'start')).length).toBe(1);
});

test('scaling: the stage fits the host width', async ({ page }) => {
  await open(page);
  const { scale, height } = await player(page).evaluate((p) => {
    const box = p.shadowRoot!.querySelector('.box') as HTMLElement;
    const scaler = p.shadowRoot!.querySelector('.scaler') as HTMLElement;
    return { scale: scaler.style.transform, height: box.getBoundingClientRect().height };
  });
  const s = 380 / 436;
  expect(Number(/scale\(([\d.]+)\)/.exec(scale)![1])).toBeCloseTo(s, 4);
  expect(Math.abs(height - 939 * s)).toBeLessThan(1);
});

test('controls are real, labelled, keyboard-focusable buttons', async ({ page }) => {
  await open(page, 'controls=restart,back,rotate,device,fullscreen');
  const labels = await player(page)
    .locator('[part=controls] button')
    .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
  expect(labels).toEqual(['Restart demo', 'Back', 'Rotate', 'Change device', 'Full screen']);
  await player(page).locator('.play').focus();
  await page.keyboard.press('Tab');
  expect(
    await player(page).evaluate((p) => p.shadowRoot!.activeElement?.getAttribute('aria-label')),
  ).toBe('Restart demo');
});

test('stop() returns to the poster and ends with reason user', async ({ page }) => {
  await open(page);
  await play(page);
  await player(page).evaluate((p) => (p as unknown as { stop(): void }).stop());
  await expect(player(page).locator('iframe')).toHaveCount(0);
  await expect(player(page).locator('[part=poster]')).toBeVisible();
  expect((await events(page, 'end'))[0]!.detail).toMatchObject({ reason: 'user' });
});

test('messages from anything but its own iframe are ignored', async ({ page }) => {
  await open(page);
  await play(page);
  // The host page itself (wrong source and origin) pretends to be the app.
  await page.evaluate(() =>
    window.postMessage(
      { tapframe: 1, type: 'toast.show', id: 'fake', payload: { text: 'forged' } },
      '*',
    ),
  );
  // The app's own toast still works afterwards, so the listener is alive.
  await app(page).locator('#toast').click();
  await expect(player(page).locator('.toast')).toHaveText('Saved');
  await expect(player(page).locator('.toast', { hasText: 'forged' })).toHaveCount(0);
});

test.describe('error states', () => {
  const card = (page: Page) => player(page).locator('.screen .card');
  const errorCode = async (page: Page) => {
    await expect.poll(async () => (await events(page, 'error')).length).toBe(1);
    return (await events(page, 'error'))[0]!.detail!.code;
  };

  test('integrity: a tampered file', async ({ page }) => {
    await open(page, 'src=/.out/tampered.tapframe');
    await player(page).locator('.play').click();
    expect(await errorCode(page)).toBe('integrity');
    await expect(card(page)).toContainText('This demo file is damaged.');
  });

  test('fetch-failed: a missing file, with Retry', async ({ page }) => {
    await open(page, 'src=/.out/missing.tapframe');
    await player(page).locator('.play').click();
    expect(await errorCode(page)).toBe('fetch-failed');
    await expect(card(page)).toContainText("Couldn't load this demo.");
    await expect(card(page).getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  test('unsupported-src: a hosted id in Phase 1', async ({ page }) => {
    await open(page, 'src=tf_abc123');
    await player(page).locator('.play').click();
    expect(await errorCode(page)).toBe('unsupported-src');
    await expect(card(page)).toContainText("Hosted demos aren't available yet.");
  });

  test('same-origin-runtime: refused, with a console error, nothing loaded', async ({ page }) => {
    const logs: string[] = [];
    page.on('console', (m) => m.type() === 'error' && logs.push(m.text()));
    await open(page, 'runtime=http://localhost:4280');
    await player(page).locator('.play').click();
    expect(await errorCode(page)).toBe('same-origin-runtime');
    expect(logs.some((l) => l.includes('runtime-origin must not be the page origin'))).toBe(true);
    await expect(player(page).locator('iframe')).toHaveCount(0);
  });

  test('runtime-timeout: no runtime.ready in 10 s', async ({ page }) => {
    test.setTimeout(30_000);
    await open(page, 'runtime=http://localhost:4283');
    await player(page).locator('.play').click();
    await expect
      .poll(async () => (await events(page, 'error')).length, { timeout: 15_000 })
      .toBe(1);
    expect((await events(page, 'error'))[0]!.detail!.code).toBe('runtime-timeout');
    await expect(card(page)).toContainText("Demo didn't start.");
  });
});

test.describe('new-tab fallback (SEC-R11)', () => {
  const state = (page: Page) =>
    player(page).evaluate((p) => (p as unknown as { state: string }).state);

  /** :4284 reports sw-unavailable when framed by the player; opened as a tab it is the real runtime. */
  async function openTab(page: Page) {
    await open(page, 'runtime=http://localhost:4284');
    await page.evaluate(() => (window.name = 'tapframe-host'));
    await player(page).locator('.play').click();
    const card = player(page).locator('.screen .card');
    await expect(card).toContainText("This browser can't run the demo here.");
    const [tab] = await Promise.all([
      page.context().waitForEvent('page'),
      card.getByRole('button', { name: 'Open demo in a new tab' }).click(),
    ]);
    const demo = tab.frameLocator('iframe');
    await expect(demo.locator('h1')).toHaveText('Tapframe Fixture', { timeout: 10_000 });
    await expect.poll(() => state(page)).toBe('running');
    const appFrame = () => tab.frames().find((f) => f.url().includes('/app/'))!;
    return { tab, demo, appFrame };
  }

  test('the demo runs with no opener and the bridge works both ways over the port', async ({
    page,
  }) => {
    const { tab, demo, appFrame } = await openTab(page);
    // Neither the tab shell nor the app frame has a way back to the host page.
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    expect(
      await appFrame().evaluate(() => [window.opener, window.top!.opener, window.parent.opener]),
    ).toEqual([null, null, null]);

    // tab -> player: events and acted-out messages (drawn on the host page).
    await demo.locator('#details').click();
    await expect
      .poll(async () => (await events(page, 'screen')).map((e) => e.detail!.path))
      .toEqual(['/', '/details']);
    await demo.locator('#toast').click();
    await expect(player(page).locator('.toast')).toHaveText('Saved');
    // player -> tab: a reply, and a command.
    await demo.locator('#share').click();
    await player(page).locator('.sheet button', { hasText: 'Close' }).dispatchEvent('click');
    await expect(demo.locator('#result')).toHaveText('dismissed');
    await player(page).getByRole('button', { name: 'Back' }).click();
    await expect(demo.locator('#screen')).toHaveText('/');

    // Restart over the port: a new session with the seed again.
    await demo.locator('#counter').click();
    await expect(demo.locator('#count')).toHaveText('4');
    await player(page).getByRole('button', { name: 'Restart demo' }).click();
    await expect.poll(async () => (await events(page, 'start')).length).toBe(2);
    await expect(demo.locator('#count')).toHaveText('3');

    // Stopping closes the tab.
    await player(page).evaluate((p) => (p as unknown as { stop(): void }).stop());
    await expect.poll(() => tab.isClosed()).toBe(true);
  });

  test('demo code cannot navigate or reach the host page', async ({ page }) => {
    const { tab, appFrame } = await openTab(page);
    const host = page.url();
    const tried = await appFrame().evaluate(() => {
      const out: Record<string, string> = {};
      const attempt = (name: string, fn: () => unknown) => {
        try {
          out[name] = String(fn());
        } catch {
          out[name] = 'threw';
        }
      };
      const evil = 'http://localhost:4283/?tabnabbed';
      attempt('opener', () => window.opener && (window.opener.location = evil));
      attempt('topOpener', () => window.top!.opener && (window.top!.opener.location = evil));
      // The host's window name is known, but an unrelated cross-origin window is not reachable by name.
      attempt('named', () => {
        const w = window.open('', 'tapframe-host');
        if (w === null) return 'blocked';
        let fresh: boolean;
        try {
          fresh = w.location.href === 'about:blank';
        } catch {
          fresh = false; // cross-origin: it found the host page
        }
        w.close();
        return fresh ? 'fresh window' : 'reached host';
      });
      return out;
    });
    expect(tried.opener).toBe('null');
    expect(tried.topOpener).toBe('null');
    expect(tried.named).not.toBe('reached host');
    await page.waitForTimeout(500);
    expect(page.url()).toBe(host);
    // The host page and the demo still work.
    await expect(tab.frameLocator('iframe').locator('h1')).toHaveText('Tapframe Fixture');
    expect(await state(page)).toBe('running');
  });
});
