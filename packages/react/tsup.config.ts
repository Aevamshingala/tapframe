import { defineConfig } from 'tsup';

// ESM + CJS (spec › Tooling). React and @tapframe/player stay external: the player is loaded with a
// dynamic import() at run time, so the app's bundler puts it in a client-only chunk. esbuild drops
// module directives when bundling, so 'use client' is put back as a banner for Next.js.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  platform: 'browser',
  target: 'es2020',
  dts: true,
  clean: true,
  banner: { js: "'use client';" },
});
