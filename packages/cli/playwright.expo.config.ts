import { defineConfig, devices } from '@playwright/test';

// M1.13 Expo E2E: fixtures/expo-basic built with this CLI and served by `tapframe preview` (see
// e2e/expo/serve-fixture.mjs). Run `pnpm build` and `npm ci` in fixtures/expo-basic first.
export default defineConfig({
  testDir: 'e2e/expo',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { trace: 'retain-on-failure', viewport: { width: 1280, height: 1100 } },
  webServer: {
    command: 'node e2e/expo/serve-fixture.mjs',
    url: 'http://localhost:4280/',
    reuseExistingServer: false,
    // The fixture build (expo export) takes one to two minutes.
    timeout: 15 * 60_000,
    stdout: 'pipe',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 1100 } },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 1100 } },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 1100 } },
    },
  ],
});
