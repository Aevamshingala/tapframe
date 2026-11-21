// Shared helpers for the runtime E2E suites: open the stand-in host page and wait for events.
import { expect, type Frame, type Page } from '@playwright/test';

export type Event = {
  demo: string;
  type: string;
  sessionId: string;
  payload: Record<string, unknown>;
  results?: Record<string, unknown>;
};

export async function open(page: Page, ...demos: string[]) {
  await page.goto(`http://localhost:4280/host.html?${demos.map((d) => `demo=${d}`).join('&')}`);
}

export async function waitFor(page: Page, demo: string, type: string): Promise<Event> {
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

/** The demo's frame (the iframe keeps its name across the runtime → app navigation). */
export async function demoFrame(page: Page, name: string): Promise<Frame> {
  await expect
    .poll(
      () =>
        page
          .frames()
          .find((f) => f.name() === name)
          ?.url() ?? '',
    )
    .toContain('/app/');
  return page.frames().find((f) => f.name() === name)!;
}

/** Every event of `type` the host page has received from `demo` so far. */
export function events(page: Page, demo: string, type: string): Promise<Event[]> {
  return page.evaluate(
    ([d, t]) =>
      (window as unknown as { __events: Event[] }).__events.filter(
        (e) => e.demo === d && e.type === t,
      ),
    [demo, type] as const,
  );
}
