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
      'packages/cli/assets/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
);
