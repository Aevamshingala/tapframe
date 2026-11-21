import { cpSync } from 'node:fs';
import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// runtime.js and sw.js are classic scripts served from the runtime origin, with every
// dependency bundled in (spec › Size budgets: runtime.js + sw.js ≤ 30 KB gzipped).
export default defineConfig({
  entry: { runtime: 'src/runtime.ts', sw: 'src/sw.ts' },
  format: ['iife'],
  platform: 'browser',
  target: 'es2020',
  outDir: 'dist',
  outExtension: () => ({ js: '.js' }),
  minify: true,
  clean: true,
  noExternal: [/.*/],
  define: { __RUNTIME_VERSION__: JSON.stringify(pkg.version) },
  onSuccess: async () => {
    cpSync('public', 'dist', { recursive: true });
  },
});
