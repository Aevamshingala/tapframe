import { defineConfig, devices } from '@playwright/test';

// M3.3 monorepo E2E: fixtures/expo-monorepo/apps/demo (an npm workspace app with hoisted
// dependencies) built with this CLI and served by `tapframe preview` (e2e/expo/serve-fixture.mjs).
// Run `pnpm build` and `npm ci` in fixtures/expo-monorepo first.
export default defineConfig({
  testDir: 'e2e/expo-monorepo',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { trace: 'retain-on-failure', viewport: { width: 1280, height: 1100 } },
  webServer: {
    command: 'node e2e/expo/serve-fixture.mjs',
    env: { TAPFRAME_FIXTURE: 'expo-monorepo/apps/demo' },
    url: 'http://localhost:4280/',
    reuseExistingServer: false,
    // The fixture build (expo export) takes a few minutes.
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
