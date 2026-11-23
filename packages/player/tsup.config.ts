import { defineConfig, type Options } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// Two builds of the same entry, both self-contained (no runtime dependencies, spec › Player › Builds):
// ESM `dist/index.js` for `@tapframe/player`, and the IIFE `dist/player.js` (≤ 40 KB gzipped).
const shared: Options = {
  entry: { index: 'src/index.ts' },
  platform: 'browser',
  target: 'es2020',
  outDir: 'dist',
  noExternal: [/.*/],
  define: { __PLAYER_VERSION__: JSON.stringify(pkg.version) },
};

export default defineConfig([
  { ...shared, format: ['esm'], dts: true },
  {
    ...shared,
    entry: { player: 'src/index.ts' },
    format: ['iife'],
    outExtension: () => ({ js: '.js' }),
    minify: true,
  },
]);
