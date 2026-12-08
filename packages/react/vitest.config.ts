import { defineConfig } from 'vitest/config';

// jsdom by default; the server rendering test opts into node with a file comment.
export default defineConfig({
  test: { include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom' },
});
