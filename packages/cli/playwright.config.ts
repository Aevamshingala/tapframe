import { defineConfig, devices } from '@playwright/test';

// M1.11: the real `tapframe preview` (dist/bin.js with its copied runtime and playground) in three
// browsers. Run `pnpm build` first.
export default defineConfig({
  testDir: 'e2e/preview',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  webServer: {
    command:
      'node e2e/preview/make-demo.mjs && node dist/bin.js preview --no-open --file e2e/.out/demo.tapframe',
    url: 'http://localhost:4280/',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
