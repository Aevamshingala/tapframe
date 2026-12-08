import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/.tapframe/**',
      '**/.next/**',
      '**/next-env.d.ts',
      'packages/cli/assets/**',
      // Generated E2E projects and builds (gitignored), e.g. tapframe record's fixture copies.
      '**/e2e/.out/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
);
