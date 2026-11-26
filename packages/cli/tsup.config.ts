import { cpSync, rmSync } from 'node:fs';
import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// The `tapframe` binary (bin.js, with a shebang) and the programmatic entry (index.js + types).
// Dependencies stay external: the CLI runs on Node from node_modules. The prebuilt React Native shims
// are copied to assets/rn-shims/ (spec › Prebuilt shims); turbo caches that folder with dist/.
export default defineConfig({
  entry: ['src/bin.ts', 'src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  dts: { entry: 'src/index.ts' },
  clean: true,
  define: { __CLI_VERSION__: JSON.stringify(pkg.version) },
  onSuccess: async () => {
    // Retries: on Windows a file can be briefly locked (EBUSY/EPERM) while other tasks run.
    rmSync('assets/rn-shims', { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    cpSync('node_modules/@tapframe/shims-react-native/dist', 'assets/rn-shims', {
      recursive: true,
    });
  },
});
