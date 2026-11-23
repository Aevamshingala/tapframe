import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// The `tapframe` binary (bin.js, with a shebang) and the programmatic entry (index.js + types).
// Dependencies stay external: the CLI runs on Node from node_modules.
export default defineConfig({
  entry: ['src/bin.ts', 'src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  dts: { entry: 'src/index.ts' },
  clean: true,
  define: { __CLI_VERSION__: JSON.stringify(pkg.version) },
});
