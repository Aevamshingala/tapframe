import * as z from 'zod';
import { DEFAULT_IGNORE_PARAMS, NetworkPolicy, PlatformLook, StatusBarStyle } from './manifest.js';

// tapframe.config.json
export const Config = z.object({
  $schema: z.string().optional(),
  name: z.string().optional(),
  id: z.string().optional(),
  device: z.string().default('pixel-8'),
  look: PlatformLook.default('android'),
  startPath: z.string().default('/'),
  statusBar: z.object({ style: StatusBarStyle, background: z.string() }).optional(),
  shims: z
    .record(
      z.string(),
      z.object({
        mode: z.string().optional(),
        options: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .default({}),
  seed: z
    .object({
      storage: z.string().optional(),
      files: z.string().optional(),
      network: z.string().optional(),
      networkPolicy: NetworkPolicy.default('replay-only'),
      liveHosts: z.array(z.string()).default([]),
      ignoreParams: z.array(z.string()).default(DEFAULT_IGNORE_PARAMS),
    })
    .prefault({}),
  session: z.object({ maxMinutes: z.number().int().min(1).max(60).default(10) }).prefault({}),
  exclude: z.array(z.string()).default([]),
  poster: z.string().optional(),
  flutter: z.object({ wasm: z.boolean().default(false) }).prefault({}),
});
export type Config = z.output<typeof Config>;
export type ConfigInput = z.input<typeof Config>;
