import { defineConfig } from 'vitest/config';

// Test-only headroom (DECISIONS M1.13-b): the real-socket and filesystem tests can pass vitest's
// 5 s default when build, typecheck, lint and every package's tests run together. Same fix as core
// (M1.9-e). No CLI timeout changes.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], environment: 'node', testTimeout: 20_000 },
});
