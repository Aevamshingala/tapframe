import * as z from 'zod';

export const PlatformLook = z.enum(['android', 'ios']);
export type PlatformLook = z.infer<typeof PlatformLook>;

export const StatusBarStyle = z.enum(['dark-content', 'light-content']);
export type StatusBarStyle = z.infer<typeof StatusBarStyle>;

export const NetworkPolicy = z.enum(['replay-only', 'replay-then-live', 'live']);
export type NetworkPolicy = z.infer<typeof NetworkPolicy>;

import { DEFAULT_IGNORE_PARAMS } from './constants.js';

export { DEFAULT_IGNORE_PARAMS };

// manifest.json, format 1. Objects with defaults use .prefault({}) so nested defaults apply.
export const Manifest = z.object({
  format: z.literal(1),
  id: z.string().regex(/^[a-z0-9_.-]+$/i),
  name: z.string().min(1).max(60),
  version: z.string(),
  buildId: z.string(),
  createdAt: z.iso.datetime(),
  cliVersion: z.string(),
  framework: z.enum(['expo', 'react-native', 'flutter']),
  runtime: z.literal('web'),
  entry: z.literal('app/index.html'),
  basePath: z.literal('/app/'),
  device: z.object({
    preset: z.string(),
    orientation: z.enum(['portrait', 'landscape']).default('portrait'),
  }),
  platformLook: PlatformLook,
  statusBar: z.object({
    style: StatusBarStyle,
    background: z.string(),
  }),
  shims: z.record(
    z.string(),
    z.object({
      shim: z.string(),
      mode: z.string().optional(),
      options: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  seed: z
    .object({
      storage: z.string().optional(),
      network: z.string().optional(),
      networkPolicy: NetworkPolicy.default('replay-only'),
      liveHosts: z.array(z.string()).default([]),
      ignoreParams: z.array(z.string()).default(DEFAULT_IGNORE_PARAMS),
    })
    .prefault({}),
  session: z
    .object({
      maxMinutes: z.number().int().min(1).max(60).default(10),
    })
    .prefault({}),
  startPath: z.string().default('/'),
  exclude: z.array(z.string()).default([]),
  poster: z.string().optional(),
});
export type Manifest = z.output<typeof Manifest>;
export type ManifestInput = z.input<typeof Manifest>;

// seed/storage.json: each map is optional, string → string.
export const SeedStorage = z.object({
  localStorage: z.record(z.string(), z.string()).optional(),
  storage: z.record(z.string(), z.string()).optional(),
  secureStorage: z.record(z.string(), z.string()).optional(),
});
export type SeedStorage = z.infer<typeof SeedStorage>;

// hashes.json: zip path → lowercase hex sha256, for every entry except hashes.json itself.
export const Hashes = z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/));
export type Hashes = z.infer<typeof Hashes>;
