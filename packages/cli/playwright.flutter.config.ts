import { defineConfig, devices } from '@playwright/test';

// M2.6 Flutter E2E: fixtures/flutter-basic built with this CLI and served by `tapframe preview`
// (see e2e/flutter/serve-fixture.mjs). Run `pnpm build` first; Flutter 3.50.1 must be on PATH.
const viewport = { width: 1280, height: 1100 };
export default defineConfig({
  testDir: 'e2e/flutter',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { trace: 'retain-on-failure', viewport },
  webServer: {
    command: 'node e2e/flutter/serve-fixture.mjs',
    url: 'http://localhost:4280/',
    reuseExistingServer: false,
    // flutter pub get + flutter build web take a few minutes on a cold machine.
    timeout: 20 * 60_000,
    stdout: 'pipe',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
});
