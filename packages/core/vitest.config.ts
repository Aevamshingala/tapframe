import { defineConfig } from 'vitest/config';

// Test-only headroom (DECISIONS M1.9-e): the filesystem tests take ~1–5 s and passed 5 s by a few ms
// when build, typecheck, lint and every package's tests ran together on 4 cores. Per-test timeouts
// (pack 120 s, zip 20 s) still apply. No runtime timeout changes.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], environment: 'node', testTimeout: 20_000 },
});
