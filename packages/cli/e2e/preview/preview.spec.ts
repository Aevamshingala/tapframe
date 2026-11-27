// M1.11 E2E: `tapframe preview` serves the playground (:4280) and the runtime origin (:4281); the
// demo file plays in <tap-frame>.
import { expect, test } from '@playwright/test';

test('the runtime origin sends the required headers', async ({ request }) => {
  const html = await request.get('http://localhost:4281/runtime.html?v=0.0.0');
  expect(html.status()).toBe(200);
  expect(html.headers()['content-security-policy']).toBe('frame-ancestors *');
  expect(html.headers()['x-frame-options']).toBeUndefined();
  expect((await request.get('http://localhost:4281/sw.js')).headers()['cache-control']).toBe(
    'no-cache',
  );
  expect((await request.get('http://localhost:4281/__tapframe/client.js')).status()).toBe(200);
  expect((await request.get('http://localhost:4281/__tapframe/samples/photo.jpg')).status()).toBe(
    200,
  );
});

test('the built file plays in the playground', async ({ page }) => {
  await page.goto('http://localhost:4280/');
  await expect(page.locator('#notice')).toBeHidden();
  const player = page.locator('tap-frame');
  await expect(player).toHaveAttribute('runtime-origin', 'http://localhost:4281');
  await player.locator('.play').click();
  const app = page.frameLocator('tap-frame iframe');
  await expect(app.locator('h1')).toHaveText('Preview E2E', { timeout: 10_000 });
  expect(await player.evaluate((p) => (p as unknown as { state: string }).state)).toBe('running');
  // A bridge message from the app reaches the player, which acts it out.
  await app.locator('#toast').click();
  await expect(player.getByText('Saved from the demo')).toBeVisible();
});
