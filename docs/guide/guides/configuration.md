---
title: Configuration
description: Every field of tapframe.config.json with its type, default, validation rules and what it does.
order: 21
---

# Configuration: `tapframe.config.json`

The config lives in the project root. It is **optional**: without it the CLI builds with defaults and
prints `No tapframe.config.json found, using defaults. Run `tapframe init` to customize.`

Schema: `Config` in `packages/schema/src/config.ts` (zod 4). Loader: `loadConfig` / `parseConfig` in
`packages/core/src/config.ts`.

## Full example

```json
{
  "name": "Fixture",
  "id": "com.example.fixture",
  "device": "pixel-8",
  "look": "android",
  "startPath": "/",
  "statusBar": { "style": "dark-content", "background": "#ffffff" },
  "shims": {
    "react-native-iap": {
      "options": {
        "products": [{ "id": "fixture.pro", "title": "Fixture Pro", "price": "$4.99" }]
      }
    },
    "expo-location": { "options": { "coords": { "latitude": 48.8566, "longitude": 2.3522 } } },
    "react-native-ble-plx": { "mode": "noop" }
  },
  "seed": {
    "storage": "demo/storage.json",
    "files": "demo/files",
    "network": "demo/network.har",
    "networkPolicy": "replay-only",
    "liveHosts": [],
    "ignoreParams": ["_", "t", "timestamp", "cacheBust"]
  },
  "session": { "maxMinutes": 10 },
  "exclude": ["/settings/delete-account"],
  "poster": "demo/poster.webp",
  "flutter": { "wasm": false }
}
```

## Fields

| Field                | Type                                                | Default                                                                                                      | What it does                                                                                                                                                                                                                 |
| -------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$schema`            | string                                              | —                                                                                                            | Allowed for editor support. No schema file is generated in Phase 1 (DECISIONS C19)                                                                                                                                           |
| `name`               | string                                              | app name (Expo config `name`; pubspec `name`)                                                                | Demo name in the manifest. **Max 60 characters** (checked at build, exit 2)                                                                                                                                                  |
| `id`                 | string                                              | Expo: `android.package` → `ios.bundleIdentifier` → `slug`. Flutter: Android `applicationId` → pubspec `name` | Demo id. Only letters, digits, `.`, `-`, `_` (checked at build, exit 2). Used in the output file name                                                                                                                        |
| `device`             | string                                              | `"pixel-8"`                                                                                                  | Default device preset: `pixel-8`, `galaxy-s24`, `iphone-16`, `iphone-se`. Unknown key → exit 2. `--device` overrides                                                                                                         |
| `look`               | `"android"` \| `"ios"`                              | `"android"`                                                                                                  | Platform look: the look font (Roboto / Inter) and look-specific system UI. `--look` overrides                                                                                                                                |
| `startPath`          | string                                              | `"/"`                                                                                                        | Route the app opens on. The player's `start-path` attribute overrides it                                                                                                                                                     |
| `statusBar`          | `{ style, background }`                             | adapter's value                                                                                              | Status bar: `style` is `"dark-content"` (dark icons) or `"light-content"`; `background` is a CSS colour. Overrides what the adapter derived (Expo: `androidStatusBar` / `userInterfaceStyle`; Flutter: white / dark-content) |
| `shims`              | record of package name → `{ mode?, options? }`      | `{}`                                                                                                         | Per-module shim settings, keyed by **package name** (e.g. `"expo-location"`, `"geolocator"`). See below                                                                                                                      |
| `seed.storage`       | string (project-relative path)                      | —                                                                                                            | JSON file packed as `seed/storage.json`                                                                                                                                                                                      |
| `seed.files`         | string (project-relative folder)                    | —                                                                                                            | Folder packed as `seed/files/**` (sample photos, documents)                                                                                                                                                                  |
| `seed.network`       | string (project-relative path)                      | —                                                                                                            | HAR file packed as `seed/network.har` (cleaned and scanned first)                                                                                                                                                            |
| `seed.networkPolicy` | `"replay-only"` \| `"replay-then-live"` \| `"live"` | `"replay-only"`                                                                                              | How cross-origin requests are answered. See [Demo data](demo-data.md#network-policies)                                                                                                                                       |
| `seed.liveHosts`     | string[]                                            | `[]`                                                                                                         | Hosts allowed to reach the real network (`api.example.com`, `localhost:8080`, `https://api.example.com`). Wildcards never match                                                                                              |
| `seed.ignoreParams`  | string[]                                            | `["_", "t", "timestamp", "cacheBust"]`                                                                       | Query parameters dropped when matching requests to the HAR                                                                                                                                                                   |
| `session.maxMinutes` | integer 1–60                                        | `10`                                                                                                         | Session length; then the player shows "Demo ended · Restart"                                                                                                                                                                 |
| `exclude`            | string[]                                            | `[]`                                                                                                         | Routes the demo blocks: a path matches when it **equals** an entry or **starts with entry + `/`**. No wildcards. A match goes back and shows "Not available in this demo"                                                    |
| `poster`             | string (project-relative image)                     | —                                                                                                            | `.webp`, `.png`, `.jpg` or `.jpeg`, packed as `poster.<ext>`. Absent → the player shows its generic phone screen                                                                                                             |
| `flutter.wasm`       | boolean                                             | `false`                                                                                                      | Flutter only: build with `--wasm` (untested in Phase 1)                                                                                                                                                                      |

> `device` and `look` are only the **defaults** saved in the file. You don't need one build per phone:
> the page can show any phone with the player's `device` attribute (the look follows it), and
> `tapframe preview --device iphone-16` previews one. See
> [Embedding the player › Attributes](embedding-the-player.md#attributes).

### `shims.<package>`

| Key       | Meaning                                                                                                                                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`    | `"noop"`: replace the module with the generic no-op shim (Expo / React Native only). Use it for a native module with no shim, or a registry module whose shim isn't built yet. Every export becomes a function; `*Async` ones resolve `undefined` |
| `options` | Options passed to the shim through `manifest.shims[<package>].options`. Each shim's options are listed in [Shims](shims.md)                                                                                                                       |

One shim can stand in for several packages (the `camera` shim covers `expo-camera` and
`expo-image-picker`). Its options are the **merged** options of every entry that uses it, in manifest
order.

Flutter has no generic no-op shim (Dart can't stand in for an arbitrary API the way a JS `Proxy`
can), so `mode` doesn't apply there.

## Paths

`seed.storage`, `seed.files`, `seed.network` and `poster` must be **relative and stay inside the
project**. Absolute paths and paths that leave the project with `..` are refused (exit 2) so a config
can't pack files from elsewhere on the machine (SEC-C31). Symlinks inside `seed.files` are refused.

Missing files are reported before the slow framework build starts:
`seed.network: "demo/network.har" wasn't found.`

## Validation

- **Invalid JSON** → exit 2 with the parser's message. A UTF-8 BOM (added by some Windows editors)
  is accepted.
- **Invalid fields** → exit 2, with one line per field path and the reason, e.g.

  ```
  error tapframe.config.json has 2 invalid fields.
    - session.maxMinutes: Too big: expected number to be <=60
    - seed.liveHosts[0]: Invalid input: expected string, received number
    Fix: Correct the fields listed above in tapframe.config.json, then run the command again.
  ```

- **Unknown keys** don't stop anything: each is a warning, with a suggestion when a known key is
  close (edit distance ≤ 2), including nested keys and keys inside `shims` entries:

  ```
  warning Unknown key 'sesion' in tapframe.config.json, did you mean 'session'?
  warning Unknown key 'seed.netwrok' in tapframe.config.json, did you mean 'seed.network'?
  ```

## Command-line overrides

| Flag             | Overrides                          |
| ---------------- | ---------------------------------- |
| `--device <key>` | `device`                           |
| `--look <look>`  | `look`                             |
| `--out <dir>`    | output folder (not a config field) |

## What goes into the manifest

The CLI copies `device`, `look`, `statusBar` (or the adapter's), `seed.networkPolicy`,
`seed.liveHosts`, `seed.ignoreParams`, `session`, `startPath` and `exclude` into `manifest.json`, and
each **shimmed** module's `mode`/`options`. `name` and `id` override the app info. See
[File format › Field by field](../concepts/file-format.md#field-by-field).
