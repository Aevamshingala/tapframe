import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The workspace root, so Turbopack follows the `workspace:*` links to packages/react and
// packages/player (Next would otherwise guess it from the lockfiles it finds).
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: { root },
  outputFileTracingRoot: root,
};

export default config;
