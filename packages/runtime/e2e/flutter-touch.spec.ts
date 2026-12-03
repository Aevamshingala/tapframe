// M2.5: client.js converts mouse pointer events to touch ones for Flutter apps, in 3 browsers.
import { expect, test } from '@playwright/test';
import { demoFrame, open, waitFor } from './helpers.js';

type Pointer = {
  type: string;
  pointerType: string;
  pointerId: number;
  isPrimary: boolean;
  inShadow: boolean;
  x: number;
  y: number;
  buttons: number;
};

test('a mouse drag reaches a Flutter app as one touch pointer, on the shadow-root target', async ({
  page,
}) => {
  await open(page, 'flutter');
  await waitFor(page, 'flutter', 'app.started');
  const frame = await demoFrame(page, 'flutter');
  const pointers = () =>
    frame.evaluate(() => (window as unknown as { __pointers: Pointer[] }).__pointers);
  const box = (await page.locator('iframe[name="flutter"]').boundingBox())!;
  const x = box.x + 100;

  // Hover only: a finger doesn't hover, so the app sees nothing.
  await page.mouse.move(x, box.y + 200);
  await page.mouse.move(x, box.y + 210, { steps: 3 });
  expect(await pointers()).toEqual([]);

  await page.mouse.down();
  await page.mouse.move(x, box.y + 60, { steps: 10 });
  await page.mouse.up();
  const seen = await pointers();
  const types = seen.map((p) => p.type);
  expect(types[0]).toBe('pointerdown');
  expect(types.at(-1)).toBe('pointerup');
  expect(types.filter((t) => t === 'pointermove').length).toBeGreaterThanOrEqual(5);
  for (const p of seen)
    expect(p).toMatchObject({
      pointerType: 'touch',
      pointerId: 1,
      isPrimary: true,
      inShadow: true,
    });
  // Same coordinates as the mouse (inside the iframe's border), pressed while moving.
  const [bx, by] = await page
    .locator('iframe[name="flutter"]')
    .evaluate((el) => [el.clientLeft, el.clientTop]);
  expect(seen[0]).toMatchObject({ x: 100 - bx!, y: 210 - by!, buttons: 1 });
  expect(seen.at(-1)).toMatchObject({ x: 100 - bx!, y: 60 - by!, buttons: 0 });

  // A secondary-button press is dropped as well.
  const before = seen.length;
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  expect((await pointers()).length).toBe(before);
});
