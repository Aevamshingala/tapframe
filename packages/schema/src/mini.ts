// The same Manifest and Hashes contracts written with zod/mini, for the runtime and player
// bundles (spec › Tech stack: "Runtime and player may use zod/mini if the size budget needs it").
// mini.test.ts checks they accept, reject and fill defaults exactly like the main schemas.
import * as z from 'zod/mini';
import { DEFAULT_IGNORE_PARAMS } from './constants.js';

const NetworkPolicy = z.enum(['replay-only', 'replay-then-live', 'live']);

export const ManifestMini = z.object({
  format: z.literal(1),
  id: z.string().check(z.regex(/^[a-z0-9_.-]+$/i)),
  name: z.string().check(z.minLength(1), z.maxLength(60)),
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
    orientation: z._default(z.enum(['portrait', 'landscape']), 'portrait'),
  }),
  platformLook: z.enum(['android', 'ios']),
  statusBar: z.object({
    style: z.enum(['dark-content', 'light-content']),
    background: z.string(),
  }),
  shims: z.record(
    z.string(),
    z.object({
      shim: z.string(),
      mode: z.optional(z.string()),
      options: z.optional(z.record(z.string(), z.unknown())),
    }),
  ),
  seed: z.prefault(
    z.object({
      storage: z.optional(z.string()),
      network: z.optional(z.string()),
      networkPolicy: z._default(NetworkPolicy, 'replay-only'),
      liveHosts: z._default(z.array(z.string()), []),
      ignoreParams: z._default(z.array(z.string()), DEFAULT_IGNORE_PARAMS),
    }),
    {},
  ),
  session: z.prefault(
    z.object({
      maxMinutes: z._default(z.number().check(z.int(), z.gte(1), z.lte(60)), 10),
    }),
    {},
  ),
  startPath: z._default(z.string(), '/'),
  exclude: z._default(z.array(z.string()), []),
  poster: z.optional(z.string()),
});

export const HashesMini = z.record(z.string(), z.string().check(z.regex(/^[0-9a-f]{64}$/)));
