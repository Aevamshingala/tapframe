import { cpSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

// The `tapframe` binary (bin.js, with a shebang) and the programmatic entry (index.js + types).
// Dependencies stay external: the CLI runs on Node from node_modules. Files the CLI serves or uses are
// copied into assets/ (turbo caches it with dist/): the prebuilt React Native shims (spec › Prebuilt
// shims), the runtime site (preview / serve-runtime), the playground page with player.js, the
// Flutter fallback font, and the Dart shims (Flutter adapter › build step 1).

/**
 * dart/tapframe_shims/<plugin>/v<major>/ without its top-level tests and Flutter tool output. Only
 * the package root is filtered: vendored code can have its own `lib/test/` (flutter_secure_storage).
 */
const DART_SHIMS = '../../dart/tapframe_shims';
const DART_SKIP = new Set([
  'test',
  '.dart_tool',
  'build',
  'pubspec.lock',
  '.flutter-plugins',
  '.flutter-plugins-dependencies',
]);

function copyDartShims(to: string) {
  for (const plugin of readdirSync(DART_SHIMS).filter(
    (d) => !d.startsWith('_') && !d.startsWith('.'),
  )) {
    for (const major of readdirSync(join(DART_SHIMS, plugin)).filter((d) => /^v\d/.test(d))) {
      const root = join(DART_SHIMS, plugin, major);
      cpSync(root, join(to, plugin, major), {
        recursive: true,
        filter: (src) => !(dirname(src) === root && DART_SKIP.has(basename(src))),
      });
    }
  }
}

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
      'assets/dart-shims',
    ]) {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
    for (const [from, to] of copies) cpSync(from, to, { recursive: true });
    copyDartShims('assets/dart-shims');
  },
});
