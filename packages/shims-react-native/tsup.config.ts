import { defineConfig, type Options } from 'tsup';

// One self-contained file per shim id (spec › Prebuilt shims): bridge-client inlined, `react` and
// `react-native` left to the app. The CLI copies dist/ into its assets/rn-shims/. Metro compiles these
// again for the app, so they stay unminified and readable. The build script empties dist/ first (two
// configs run in parallel, so tsup's clean would race).
const SHIMS = [
  'storage',
  'secure-storage',
  'haptics',
  'notifications',
  'camera',
  'location',
  'share',
  'purchases',
  'auth',
  'media-library',
  'biometrics',
  'filesystem',
  'sensors',
];
const common: Options = {
  platform: 'browser',
  target: 'es2020',
  outDir: 'dist',
  outExtension: () => ({ js: '.js' }),
  external: ['react', 'react-native'],
  noExternal: ['@tapframe/bridge-client'],
};

export default defineConfig([
  {
    ...common,
    entry: Object.fromEntries(SHIMS.map((id) => [id, `src/shims/${id}.ts`])),
    format: ['esm'],
    splitting: false,
  },
  { ...common, entry: { noop: 'src/shims/noop.ts' }, format: ['cjs'] },
]);
