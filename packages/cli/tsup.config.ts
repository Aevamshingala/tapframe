import { cpSync, rmSync } from 'node:fs';
import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// The `tapframe` binary (bin.js, with a shebang) and the programmatic entry (index.js + types).
// Dependencies stay external: the CLI runs on Node from node_modules. Files the CLI serves or uses are
// copied into assets/ (turbo caches it with dist/): the prebuilt React Native shims (spec › Prebuilt
// shims), the runtime site (preview / serve-runtime) and the playground page with player.js.
export default defineConfig({
  entry: ['src/bin.ts', 'src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  dts: { entry: 'src/index.ts' },
  clean: true,
  define: { __CLI_VERSION__: JSON.stringify(pkg.version) },
  onSuccess: async () => {
    const copies: [string, string][] = [
      ['node_modules/@tapframe/shims-react-native/dist', 'assets/rn-shims'],
      ['node_modules/@tapframe/runtime/dist', 'assets/runtime'],
      ['node_modules/@tapframe/playground/index.html', 'assets/playground/index.html'],
      ['node_modules/@tapframe/player/dist/player.js', 'assets/playground/player.js'],
      ['node_modules/@tapframe/adapter-flutter/assets/fonts', 'assets/flutter-fonts'],
    ];
    // Retries: on Windows a file can be briefly locked (EBUSY/EPERM) while other tasks run.
    for (const dir of [
      'assets/rn-shims',
      'assets/runtime',
      'assets/playground',
      'assets/flutter-fonts',
    ]) {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
    for (const [from, to] of copies) cpSync(from, to, { recursive: true });
  },
});
