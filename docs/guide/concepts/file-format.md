---
title: The .tapframe file format
description: Format 1 in full. Zip layout, manifest.json fields and defaults, hashes.json, seed files, size and zip-bomb limits, and how readers validate a file.
order: 12
---

# The `.tapframe` file format (format 1)

A `.tapframe` file is a **zip** (DEFLATE, written with fflate). Paths are POSIX, UTF-8, with no
leading slash. The contract lives in `packages/schema` (`Manifest`, `Hashes`, `SeedStorage`) and in
spec › Shared contracts › File layout. It changes only together with the spec and the schemas.

## Layout

```
manifest.json          required; ALWAYS the first zip entry
app/index.html         required; the compiled web build lives under app/
app/**                 all build assets, paths relative to app/ (app fonts too)
seed/storage.json      optional; key/value snapshot for storage shims
seed/network.har       optional; recorded HTTP responses (HAR 1.2)
seed/files/**          optional; sample photos etc. used by shims
poster.webp            optional; still image shown before start (.webp, .png, .jpg or .jpeg)
hashes.json            required; sha256 of every other file (written last)
```

The CLI writes entries in this order: `manifest.json`, then every other file **sorted by path**, then
`hashes.json`. Entry times come from `manifest.createdAt`, so **the same input always produces the
same bytes**.

Look fonts (Roboto for the Android look, Inter for the iOS look) are **not** in the file: they ship
with the runtime at `/__tapframe/fonts/`.

## Rules

| Rule                                                                                       | Why                                                              |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `manifest.json` is the first entry                                                         | Readers can check the format before unzipping the rest           |
| Max **50 MB** for the whole file; CLI warns over **10 MB**                                 | Download time; browser memory                                    |
| No symlinks                                                                                | A zip can't carry them safely; the CLI refuses to pack them      |
| No `..`, `.` or empty segments; no absolute paths, drive letters, backslashes or NUL bytes | Path traversal when unpacking                                    |
| No duplicate entries                                                                       | Ambiguity about which copy is real                               |
| Only stored and DEFLATE entries; no ZIP64, no encryption                                   | Keeps the reader small and safe (`unsupported-format` otherwise) |

### Zip-bomb limits

Readers (`@tapframe/core/zip`, used by the CLI and bundled into the runtime) check these **first
against the sizes declared in the central directory, before decompressing anything**, and again
**against the actual bytes while decompressing**:

| Limit                            | Value    |
| -------------------------------- | -------- |
| Entries                          | ≤ 20,000 |
| Uncompressed size per entry      | ≤ 100 MB |
| Uncompressed size of all entries | ≤ 200 MB |

An entry whose actual size differs from its declared size, or any limit violation, is an
**`integrity`** error. Inflation stops at the first byte past the declared size, so memory never
exceeds the checked limit.

## `manifest.json`

Source: `packages/schema/src/manifest.ts` (zod 4). Objects with defaults use `.prefault({})`, so
nested defaults apply even when the whole object is missing.

```ts
export const Manifest = z.object({
  format: z.literal(1),
  id: z.string().regex(/^[a-z0-9_.-]+$/i), // e.g. com.vaqnova.mommycolor
  name: z.string().min(1).max(60),
  version: z.string(), // app version, free text
  buildId: z.string(), // unique per build (ULID)
  createdAt: z.iso.datetime(),
  cliVersion: z.string(),
  framework: z.enum(['expo', 'react-native', 'flutter']),
  runtime: z.literal('web'), // reserved for future values
  entry: z.literal('app/index.html'),
  basePath: z.literal('/app/'), // the build is compiled for this path
  device: z.object({
    preset: z.string(), // key in devices.json
    orientation: z.enum(['portrait', 'landscape']).default('portrait'),
  }),
  platformLook: z.enum(['android', 'ios']),
  statusBar: z.object({
    style: z.enum(['dark-content', 'light-content']),
    background: z.string(), // CSS color
  }),
  shims: z.record(
    z.string(),
    z.object({
      shim: z.string(), // shim id, e.g. 'camera'
      mode: z.string().optional(), // e.g. 'noop'
      options: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  seed: z
    .object({
      storage: z.string().optional(), // path in zip
      network: z.string().optional(),
      networkPolicy: z.enum(['replay-only', 'replay-then-live', 'live']).default('replay-only'),
      liveHosts: z.array(z.string()).default([]),
      ignoreParams: z.array(z.string()).default(['_', 't', 'timestamp', 'cacheBust']),
    })
    .prefault({}),
  session: z
    .object({
      maxMinutes: z.number().int().min(1).max(60).default(10),
    })
    .prefault({}), // every reload starts a fresh session
  startPath: z.string().default('/'),
  exclude: z.array(z.string()).default([]),
  poster: z.string().optional(),
});
```

### Field by field

| Field                                             | Set by the CLI from                                                                                                                                   | Used by                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `format`                                          | always `1`                                                                                                                                            | runtime (rejects other values: `unsupported-format`)    |
| `id`                                              | `config.id`, else the adapter's app id (Expo: `android.package` → `ios.bundleIdentifier` → `slug`; Flutter: Android `applicationId` → pubspec `name`) | output file name                                        |
| `name`                                            | `config.name`, else app name (Expo config `name`; pubspec `name`); max 60 chars                                                                       | player (title)                                          |
| `version`                                         | Expo config `version`; pubspec `version`; default `1.0.0`                                                                                             | output file name                                        |
| `buildId`                                         | a fresh ULID (26 chars, Crockford base32, sorts by time)                                                                                              | output file name (last 8 chars, lower case)             |
| `createdAt`                                       | build time, ISO 8601                                                                                                                                  | zip entry times                                         |
| `cliVersion`                                      | the CLI's package version                                                                                                                             | diagnostics                                             |
| `framework`                                       | detected framework                                                                                                                                    | client.js (touch mode: Flutter gets pointer conversion) |
| `runtime`, `entry`, `basePath`                    | constants                                                                                                                                             | reserved; validated                                     |
| `device.preset`                                   | `--device`, else `config.device` (default `pixel-8`)                                                                                                  | player (default frame)                                  |
| `platformLook`                                    | `--look`, else `config.look` (default `android`)                                                                                                      | client.js (look font), shims (UI style)                 |
| `statusBar`                                       | `config.statusBar`, else the adapter's value, else `#ffffff` / `dark-content`                                                                         | player status bar                                       |
| `shims`                                           | one entry per **shimmed** module from the scan, keyed by package name, with `mode`/`options` from `config.shims`                                      | shims read their options here                           |
| `seed.storage` / `seed.network`                   | `seed/storage.json` / `seed/network.har` when configured                                                                                              | runtime                                                 |
| `seed.networkPolicy`, `liveHosts`, `ignoreParams` | copied from config                                                                                                                                    | service worker                                          |
| `session.maxMinutes`                              | copied from config                                                                                                                                    | player session timer                                    |
| `startPath`                                       | copied from config (the player's `start-path` attribute overrides it)                                                                                 | runtime (first navigation)                              |
| `exclude`                                         | copied from config                                                                                                                                    | client.js (blocked routes)                              |
| `poster`                                          | `poster.<ext>` when `config.poster` is set                                                                                                            | player                                                  |

### Example

```json
{
  "format": 1,
  "id": "com.example.fixture",
  "name": "Tapframe Fixture",
  "version": "1.0.0",
  "buildId": "01JDX3Q7ZV7H6N4X9K2P8R5T3M",
  "createdAt": "2026-12-04T10:15:00.000Z",
  "cliVersion": "0.0.0",
  "framework": "expo",
  "runtime": "web",
  "entry": "app/index.html",
  "basePath": "/app/",
  "device": { "preset": "pixel-8", "orientation": "portrait" },
  "platformLook": "android",
  "statusBar": { "style": "dark-content", "background": "#ffffff" },
  "shims": {
    "expo-haptics": { "shim": "haptics" },
    "react-native-iap": {
      "shim": "purchases",
      "options": { "products": [{ "id": "fixture.pro", "title": "Fixture Pro", "price": "$4.99" }] }
    }
  },
  "seed": {
    "storage": "seed/storage.json",
    "network": "seed/network.har",
    "networkPolicy": "replay-only",
    "liveHosts": [],
    "ignoreParams": ["_", "t", "timestamp", "cacheBust"]
  },
  "session": { "maxMinutes": 10 },
  "startPath": "/",
  "exclude": ["/settings/delete-account"]
}
```

## `hashes.json`

```json
{ "<zip path>": "<lowercase hex sha256>", "…": "…" }
```

- One entry for **every file in the zip except `hashes.json` itself**, including `manifest.json`.
- Every file must have a hash and every hash must have a file.
- zod: `Hashes = z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/))`.

`hashes.json` detects corruption and tampering in transit. It is **not authenticity**: anyone can
rebuild a file with new hashes (SEC-R4; files aren't signed).

## `seed/storage.json`

```json
{
  "localStorage": { "theme": "dark" },
  "storage": { "count": "3" },
  "secureStorage": { "token": "demo-token" }
}
```

Each map is optional, string → string.

| Map             | Seeds                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `localStorage`  | client.js's in-memory `window.localStorage`                                                                    |
| `storage`       | the `storage` shim (AsyncStorage; Flutter `shared_preferences`, values typed, see [Shims](../guides/shims.md)) |
| `secureStorage` | the `secure-storage` shim (expo-secure-store; `flutter_secure_storage`)                                        |

The runtime keeps only string → string entries under these three keys; an unreadable file is ignored.

## `seed/network.har`

A standard HAR 1.2 file (browser DevTools "Save all as HAR"). Before packing, `core.pack` removes
sensitive headers and cookies and scans for secrets (SEC-R3). A HAR that isn't valid JSON stops the
build (`invalid-seed`, exit 2). See [Demo data](../guides/demo-data.md#recorded-network-har).

## `seed/files/**`

Copied from the folder `config.seed.files`. Served to the app at `/__seed/files/<path>` from the
session cache. Used by the `camera` shim (`options.photo`) and seeded into the `filesystem` shim.

## How readers validate a file

The CLI (`core.unpack`, also used by `tapframe preview --file`) and the runtime
(`runtime/src/lib/unpack.ts`) apply the same checks, in this order:

1. Size ≤ 50 MB (`too-large`).
2. The first local file header is `manifest.json` (`unsupported-format`).
3. Central directory: entry count, declared sizes, compression method, no encryption (limits →
   `integrity`, format problems → `unsupported-format`).
4. Inflate each entry, counting actual bytes (`integrity` on a size lie).
5. Each path is safe and appears once (`unsafe-path` / `unsupported-format`).
6. `manifest.json`, `hashes.json` and `app/index.html` exist (`unsupported-format`).
7. `manifest.json` matches format 1; `hashes.json` is a path → sha256 map (`unsupported-format`).
8. Every file's sha256 matches and every hash has a file (`integrity`).

The runtime uses `ManifestMini` / `HashesMini` from `@tapframe/schema/mini` (zod/mini) to stay
within its size budget; a test proves they accept, reject and default exactly like the full schemas.

## Versioning

The `format` number changes **only when old players can't read new files**. The runtime must keep
playing every format-1 file and work with every 1.x player.
