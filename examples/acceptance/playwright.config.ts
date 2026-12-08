import { defineConfig, devices } from '@playwright/test';

// Phase 1 acceptance (M3.7): builds both sample apps with the local CLI (build.mjs), serves the
// acceptance page on :5173 (serve.mjs) and the runtime with `tapframe serve-runtime` on :4281, then
// plays both demos in Chromium, Firefox and WebKit. Run `pnpm build` at the root and `npm ci` in
// examples/expo-sample first; Flutter 3.50.1 must be on PATH. TAPFRAME_ACCEPTANCE_SKIP_BUILD=1 reuses
// the files already in dist/.
const viewport = { width: 1280, height: 1100 };
const build = process.env.TAPFRAME_ACCEPTANCE_SKIP_BUILD === '1' ? '' : 'node build.mjs && ';

export default defineConfig({
  testDir: '.',
  testMatch: 'acceptance.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  // A first load in a newly launched browser pays a one-off service worker and cache cost.
  timeout: 90_000,
  use: { trace: 'retain-on-failure', viewport },
  webServer: [
    {
      command: `${build}node serve.mjs`,
      url: 'http://localhost:5173/',
      reuseExistingServer: false,
      // expo export plus flutter build web take several minutes on a cold machine.
      timeout: 25 * 60_000,
      stdout: 'pipe',
    },
    {
      command: 'node ../../packages/cli/dist/bin.js serve-runtime',
      url: 'http://localhost:4281/runtime.html',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
});
