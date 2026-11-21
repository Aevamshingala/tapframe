import { cpSync, mkdirSync } from 'node:fs';
import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// runtime.js, sw.js and client.js are classic scripts served from the runtime origin, with every
// dependency bundled in (spec › Size budgets: runtime.js + sw.js ≤ 30 KB, client.js ≤ 15 KB gzipped).
// Look fonts (OFL-1.1) are copied from @fontsource-variable to /__tapframe/fonts/.
const FONTS = ['roboto', 'inter'];
const SUBSETS = ['latin', 'latin-ext'];
export default defineConfig({
  entry: { runtime: 'src/runtime.ts', sw: 'src/sw.ts', '__tapframe/client': 'src/client.ts' },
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
    mkdirSync('dist/__tapframe/fonts', { recursive: true });
    for (const font of FONTS) {
      const dir = `node_modules/@fontsource-variable/${font}`;
      for (const subset of SUBSETS) {
        cpSync(
          `${dir}/files/${font}-${subset}-wght-normal.woff2`,
          `dist/__tapframe/fonts/${font}-${subset}.woff2`,
        );
      }
      cpSync(`${dir}/LICENSE`, `dist/__tapframe/fonts/${font}-OFL.txt`);
    }
  },
});
