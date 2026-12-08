import { defineConfig, devices } from '@playwright/test';

// M3.4 E2E: @tapframe/react in this Next.js App Router app, both as `next dev` (:4290, where React
// reports every hydration mismatch) and as `next build && next start` (:4292), with the runtime
// from `tapframe serve-runtime` (:4291). See e2e/serve.mjs. Run `pnpm build` at the repo root first.
const modes = [
  { mode: 'dev', baseURL: 'http://127.0.0.1:4290' },
  { mode: 'prod', baseURL: 'http://127.0.0.1:4292' },
];
const browsers = [
  { name: 'chromium', device: devices['Desktop Chrome'] },
  { name: 'firefox', device: devices['Desktop Firefox'] },
  { name: 'webkit', device: devices['Desktop Safari'] },
];

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  webServer: {
    command: 'node e2e/serve.mjs',
    // The dev server starts last; the request also compiles the home page once.
    url: 'http://127.0.0.1:4290/',
    reuseExistingServer: false,
    timeout: 10 * 60_000,
    stdout: 'pipe',
  },
  projects: modes.flatMap(({ mode, baseURL }) =>
    browsers.map(({ name, device }) => ({
      name: `${name}-${mode}`,
      use: { ...device, baseURL },
    })),
  ),
});
