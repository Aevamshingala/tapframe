import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// `react` and `react-native` are the app's; tests use small fakes in their place.
const fake = (name: string) => fileURLToPath(new URL(`./src/test/${name}.ts`, import.meta.url));
export default defineConfig({
  resolve: { alias: { react: fake('react'), 'react-native': fake('react-native') } },
  test: { include: ['src/**/*.test.ts'], environment: 'jsdom' },
});
