import { defineConfig, devices } from '@playwright/test';

// M3.2 `tapframe record` E2E: records the fixtures' request through their real dev servers (Expo,
// and Flutter when it is installed), builds each copy with the recorded HAR and plays it in
// `tapframe preview` (see e2e/record). The tests start their own processes. Run `pnpm build` and
// `npm ci` in fixtures/expo-basic first.
export default defineConfig({
  testDir: 'e2e/record',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  // A first dev compile and a framework build each take one to five minutes.
  timeout: 20 * 60_000,
  use: { trace: 'retain-on-failure', viewport: { width: 1280, height: 1100 } },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 1100 } },
    },
  ],
});
