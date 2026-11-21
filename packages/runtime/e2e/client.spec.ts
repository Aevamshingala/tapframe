// M1.4: client.js inside a real app frame, in 3 browsers.
import { expect, test } from '@playwright/test';
import { demoFrame, events, open, waitFor } from './helpers.js';

const send = (page: import('@playwright/test').Page, type: string, payload: unknown = {}) =>
  page.evaluate(
    ([t, p]) =>
      (window as unknown as { __send: (n: string, t: string, p: unknown) => void }).__send(
        'demo-a',
        t,
        p,
      ),
    [type, payload] as const,
  );

test.beforeEach(async ({ page }) => {
  await open(page, 'demo-a');
  await waitFor(page, 'demo-a', 'smoke.results');
});

test('sends app.started once, with the route (no session id) and the app boot time', async ({
  page,
}) => {
  const started = await waitFor(page, 'demo-a', 'app.started');
  expect(started.payload).toEqual({ path: '/', appBootMs: expect.any(Number) });
  expect(await events(page, 'demo-a', 'app.started')).toHaveLength(1);
  const frame = await demoFrame(page, 'demo-a');
  const api = await frame.evaluate(() => {
    const t = (window as unknown as { __tapframe: { isDemo: boolean; manifest: { id: string } } })
      .__tapframe;
    return { isDemo: t.isDemo, id: t.manifest.id, frozen: Object.isFrozen(t) };
  });
  expect(api).toEqual({ isDemo: true, id: 'com.tapframe.smoke', frozen: true });
});

test('routes: app.route, excluded routes, and the player’s navigate and back', async ({ page }) => {
  const frame = await demoFrame(page, 'demo-a');
  const routes = async () => (await events(page, 'demo-a', 'app.route')).map((e) => e.payload.path);

  await frame.evaluate(() => history.pushState(null, '', '/app/details?id=7'));
  await expect.poll(routes).toEqual(['/details?id=7']);

  await frame.evaluate(() => history.pushState(null, '', '/app/settings/delete-account'));
  const toast = await waitFor(page, 'demo-a', 'toast.show');
  expect(toast.payload).toEqual({ text: 'Not available in this demo' });
  await expect.poll(() => frame.url()).toMatch(/\/app\/details\?id=7$/);

  await send(page, 'system.navigate', { path: '/from-player' });
  await expect.poll(() => frame.url()).toMatch(/\/app\/from-player$/);
  await send(page, 'system.navigate', { path: '//evil.test/x' }); // ignored
  await send(page, 'system.back');
  await expect.poll(() => frame.url()).toMatch(/\/app\/details\?id=7$/);
  expect(await routes()).toEqual(['/details?id=7', '/from-player', '/details?id=7']);
});

test('vibrate, errors and network misses reach the player as bridge messages', async ({ page }) => {
  const frame = await demoFrame(page, 'demo-a');
  expect(await frame.evaluate(() => navigator.vibrate(100))).toBe(true);
  expect((await waitFor(page, 'demo-a', 'haptics.impact')).payload).toEqual({ style: 'medium' });

  await frame.evaluate(() => {
    setTimeout(() => {
      throw new Error('boom');
    });
    void Promise.reject(new Error('rejected'));
  });
  const analytics = async () =>
    (await events(page, 'demo-a', 'analytics.event')).map((e) => e.payload);
  await expect.poll(analytics).toEqual(
    expect.arrayContaining([
      // Forwarded from the worker, without the query string.
      { name: 'network.miss', props: { url: 'https://api.fixture.test/missing' } },
      { name: 'app.error', props: { message: expect.stringContaining('boom') } },
      { name: 'app.error', props: { message: 'rejected' } },
    ]),
  );
});

test('touch emulation: finger dot, drag to scroll, and a drag is not a click', async ({ page }) => {
  const frame = await demoFrame(page, 'demo-a');
  const box = (await frame.locator('#list').boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 10, { steps: 10 });
  await page.mouse.up();
  const after = await frame.evaluate(() => ({
    top: document.getElementById('list')!.scrollTop,
    clicks: (window as unknown as { __clicks: number }).__clicks,
    dot: [...document.documentElement.children].some(
      (el) =>
        el.getAttribute('aria-hidden') === 'true' && (el as HTMLElement).style.display === 'block',
    ),
    cursor: getComputedStyle(document.body).cursor,
  }));
  expect(after.top).toBeGreaterThanOrEqual(80);
  expect(after.clicks).toBe(0);
  expect(after.dot).toBe(true);
  expect(after.cursor).toBe('none');

  await page.mouse.click(x, box.y + 60);
  expect(await frame.evaluate(() => (window as unknown as { __clicks: number }).__clicks)).toBe(1);
});

test('look fonts are served from the runtime and alias the system family names', async ({
  page,
}) => {
  const frame = await demoFrame(page, 'demo-a');
  const result = await frame.evaluate(async () => {
    await document.fonts.load('16px Arial');
    await document.fonts.load('16px system-ui');
    const families = [...document.fonts].map((f) => [f.family.replace(/"/g, ''), f.status]);
    return {
      served: (await fetch('/__tapframe/fonts/roboto-latin.woff2')).status,
      arialLoaded: families.some(([f, s]) => f === 'Arial' && s === 'loaded'),
      aliased: [...new Set(families.map(([f]) => f))].sort(),
    };
  });
  expect(result.served).toBe(200);
  expect(result.arialLoaded).toBe(true);
  expect(result.aliased).toEqual(
    [
      '-apple-system',
      'Arial',
      'BlinkMacSystemFont',
      'Helvetica',
      'Helvetica Neue',
      'Roboto',
      'Segoe UI',
    ].sort(),
  );
});

test('system.reset deletes the session’s databases and restarts the runtime', async ({ page }) => {
  const first = await waitFor(page, 'demo-a', 'smoke.results');
  const frame = await demoFrame(page, 'demo-a');
  await frame.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('resetdb', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => resolve(r.result.close());
      }),
  );
  await send(page, 'system.reset');
  await expect.poll(async () => (await events(page, 'demo-a', 'smoke.results')).length).toBe(2);
  const second = (await events(page, 'demo-a', 'smoke.results'))[1]!;
  expect(second.results!.sessionId).not.toBe(first.results!.sessionId);
  // Seed values come back: the in-memory storage starts again from the seed.
  expect(second.results!.storage).toEqual({ localStorage: { counter: '3' } });
  const names = await (
    await demoFrame(page, 'demo-a')
  ).evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const w = new Worker(
          URL.createObjectURL(
            new Blob(['indexedDB.databases().then((d) => postMessage(d.map((x) => x.name)))'], {
              type: 'text/javascript',
            }),
          ),
        );
        w.onmessage = (e) => resolve(e.data as string[]);
      }),
  );
  expect(names).not.toContain(`tapframe:${String(first.results!.sessionId)}:resetdb`);
});
