// M1.3 smoke tests: the assembled runtime (runtime.html + runtime.js + sw.js) in 3 browsers.
import { expect, test, type Page } from '@playwright/test';

type Event = {
  demo: string;
  type: string;
  sessionId: string;
  payload: Record<string, unknown>;
  results?: Record<string, unknown>;
};

async function open(page: Page, ...demos: string[]) {
  await page.goto(`http://localhost:4280/host.html?${demos.map((d) => `demo=${d}`).join('&')}`);
}

async function waitFor(page: Page, demo: string, type: string): Promise<Event> {
  try {
    const handle = await page.waitForFunction(
      ([d, t]) =>
        (window as unknown as { __events: Event[] }).__events.find(
          (e) => e.demo === d && e.type === t,
        ),
      [demo, type] as const,
      { timeout: 15_000 },
    );
    return (await handle.jsonValue()) as Event;
  } catch (error) {
    // Show how far each demo got, so a timeout is diagnosable from the report alone.
    const events = await page.evaluate(() =>
      (window as unknown as { __events: Event[] }).__events.map(
        (e) => `${e.demo}:${e.type}:${JSON.stringify(e.payload).slice(0, 120)}`,
      ),
    );
    const frames = await Promise.all(
      page
        .frames()
        .map(
          async (f) =>
            `${f.url()} => ${(await f.content().catch(() => '?')).split(String.fromCharCode(10)).join(' ').slice(0, 300)}`,
        ),
    );
    throw new Error(
      [`No ${type} from ${demo}. Events:`, ...events, 'Frames:', ...frames].join(' | '),
      {
        cause: error,
      },
    );
  }
}

test('loads a hand-packed demo and serves it from the session cache', async ({ page }) => {
  await open(page, 'demo-a');
  const ready = await waitFor(page, 'demo-a', 'runtime.ready');
  expect(ready.payload.runtimeVersion).toBe('0.0.0');
  const loaded = await waitFor(page, 'demo-a', 'runtime.loaded');
  expect((loaded.payload.manifest as { id: string }).id).toBe('com.tapframe.smoke');

  const { results: r, sessionId } = await waitFor(page, 'demo-a', 'app.started');
  expect(r).toMatchObject({
    sessionId,
    storage: { localStorage: { counter: '3' } },
    data: '200:{"demo":"A"}',
    deepLink: 200, // SPA fallback to index.html
    missingAsset: 404,
    internalKey: 404, // /__seed/<session>/ is never served
    seedFile: '200:seed file',
  });
  expect(r!.timings).toMatchObject({
    unzipHashMs: expect.any(Number),
    cacheWriteMs: expect.any(Number),
  });
  await expect(page.frameLocator('iframe').locator('h1')).toHaveText('Smoke');
});

test('replays the HAR in order, misses with 503, and the CSP blocks everything else', async ({
  page,
}) => {
  await open(page, 'demo-a');
  const { results: r } = await waitFor(page, 'demo-a', 'app.started');
  expect(r).toMatchObject({
    replay: '200:first recorded', // ignoreParams: `_` dropped from the key
    replayAgain: '200:second recorded',
    miss: '503:{"error":"tapframe: response not recorded"}',
    // The worker tells the app frame, without the query string (it may hold personal data).
    missMessage: {
      tapframe: 1,
      type: 'network.miss',
      payload: { url: 'https://api.fixture.test/missing' },
    },
    notRecordedOrigin: 'blocked', // not in connect-src
    liveHostInReplayOnly: '200:recorded live', // replay-only: recorded, never fetched live
    violation: 'connect-src',
  });
});

test('a demo page cannot create sessions through the worker', async ({ page }) => {
  await open(page, 'demo-a');
  const { results: r } = await waitFor(page, 'demo-a', 'app.started');
  expect(r!.forgedStore).toBe('forbidden');
});

test('live mode ignores the HAR and never sends the visitor’s cookies', async ({
  page,
  context,
  browserName,
}) => {
  // Playwright's Windows WebKit sends cookies even for fetch(url, { credentials: 'omit' }) on any page,
  // so the worker can't prevent it there (SEC-R10). Expected to fail until WebKit fixes it.
  test.fail(
    browserName === 'webkit' && process.platform === 'win32',
    'SEC-R10: WebKit (Windows) ignores credentials: omit',
  );
  await context.addCookies([{ name: 'visitor', value: 'secret', domain: 'localhost', path: '/' }]);
  await open(page, 'live');
  const { results: r } = await waitFor(page, 'live', 'app.started');
  expect(JSON.parse(String(r!.live).slice(4))).toEqual({
    fresh: true,
    cookie: null,
    referer: null,
  });
  expect(String(r!.live).startsWith('200:')).toBe(true);
  expect(r!.recordedOriginInLive).toBe('blocked'); // HAR origins are not in connect-src in live mode
});

test('a tampered file is rejected with integrity', async ({ page }) => {
  await open(page, 'tampered');
  const error = await waitFor(page, 'tampered', 'runtime.error');
  expect(error.payload.code).toBe('integrity');
});

test('two demos on one page keep their own files', async ({ page }) => {
  await open(page, 'demo-a', 'demo-b');
  const a = await waitFor(page, 'demo-a', 'app.started');
  const b = await waitFor(page, 'demo-b', 'app.started');
  expect(a.results!.data).toBe('200:{"demo":"A"}');
  expect(b.results!.data).toBe('200:{"demo":"B"}');
  expect(a.sessionId).not.toBe(b.sessionId);
});

test('a repeat visit is controlled (claim step, Firefox)', async ({ context }) => {
  for (let visit = 1; visit <= 3; visit++) {
    const page = await context.newPage();
    await open(page, 'demo-a');
    const { results: r } = await waitFor(page, 'demo-a', 'app.started');
    expect(r!.data, `visit ${visit}`).toBe('200:{"demo":"A"}');
    await page.close();
  }
});
