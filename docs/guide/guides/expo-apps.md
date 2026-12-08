---
title: Expo / React Native apps
description: Building an Expo or bare React Native app into a demo. Requirements, how dependencies are classified, what the build changes in its temporary copy, and common problems.
order: 24
---

# Expo / React Native apps

`@tapframe/adapter-expo` builds Expo projects, and bare React Native projects that have
`react-native-web` and the `expo` package, into a single-page web app served from `/app/`, with
native modules swapped for shims.

## Requirements

| Requirement                                                                                                               | Checked by      | If missing                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expo` in `dependencies` (or `react-native` + `react-native-web`)                                                         | detect          | exit 3: no project found                                                                                                                                                |
| Bare RN: the `expo` package installed                                                                                     | build           | exit 3: `This React Native project doesn't have the 'expo' package, which Tapframe needs to build for web. Install expo in the project, then run tapframe build again.` |
| Node matching the **installed `expo` package's `engines.node`** (`>=20` when it has none). Expo SDK 58 needs **`^22.13`** | toolchain check | exit 4: `Expo needs Node ^22.13.0; you have 20.11.0. Install a matching Node version and run tapframe build again.`                                                     |
| `npx expo --version` works in the project (the project's local Expo CLI)                                                  | toolchain check | exit 4: install the project's dependencies (`npm install`)                                                                                                              |
| `react-dom`, `react-native-web`, `@expo/metro-runtime` resolvable from the project root                                   | toolchain check | exit 4: `Run: npx expo install react-dom react-native-web @expo/metro-runtime`                                                                                          |
| Dependencies installed in the project's own `node_modules`                                                                | scan            | blocking: "Not installed in node_modules…"                                                                                                                              |
| Expo SDK 52 or newer (tested on SDK 58)                                                                                   | —               | —                                                                                                                                                                       |

Tapframe **never installs anything** into your project. `@expo/metro-runtime` is checked with
`require.resolve` from the project root, because it is usually an indirect dependency (it isn't in the
default template's `package.json`).

Apps inside a monorepo (hoisted `node_modules`) are supported: see [Monorepos](#monorepos).

## How dependencies are classified

`tapframe doctor` and `tapframe build` look at every entry in `dependencies` (not
`devDependencies`), in this order:

| #   | Rule                                                                                                                                                                                                                                                                                                                                                        | Status     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 0   | The framework itself: `react`, `react-dom`, `react-native`, `react-native-web`, `expo`, `@expo/metro-runtime`                                                                                                                                                                                                                                               | `ignored`  |
| 1   | In the **shim registry** (see [Shims](shims.md#react-native-module-map)). With `"mode": "noop"` in the config, the generic no-op shim instead                                                                                                                                                                                                               | `shimmed`  |
| 2   | In the **web allowlist**: `react-native-svg`, `react-native-reanimated`, `react-native-gesture-handler`, `react-native-safe-area-context`, `expo-router`, `expo-font`, `expo-linear-gradient`, `expo-image`, `expo-constants`, `expo-status-bar`, `react-native-worklets`, `expo-splash-screen`, `expo-symbols`, `expo-glass-effect`, `@react-navigation/*` | `web`      |
| —   | Not found in `node_modules`                                                                                                                                                                                                                                                                                                                                 | `blocking` |
| 3   | Has `*.web.js` / `*.web.ts` files (searched up to 8 levels, 20,000 entries, outside nested `node_modules`, symlinks not followed), or `expo-module.config.json` lists `web` in `platforms`                                                                                                                                                                  | `web`      |
| 4   | Has `android/` or `ios/` folders, or an `expo-module.config.json` without `web`. With `"mode": "noop"`: shimmed with the no-op shim                                                                                                                                                                                                                         | `blocking` |
| 5   | Anything else (pure JavaScript)                                                                                                                                                                                                                                                                                                                             | `web`      |

The last four allowlist entries have native folders and no `.web` files but run on the web through
their JavaScript (checked against the SDK 58 default template).

### Fixing a blocking module

The note on each blocking line says what to do. Your options:

1. **Replace it with a no-op** if the demo can live without it:

   ```json
   "shims": { "react-native-ble-plx": { "mode": "noop" } }
   ```

   The generic `noop` shim makes every export a function: names ending in `Async` return a resolved
   Promise (of `undefined`), all others return `undefined`, so a component renders nothing. The code
   path must cope with `undefined` results.

2. **Guard it in the app** with the demo flag: `process.env.EXPO_PUBLIC_TAPFRAME === '1'` at build
   time, or `window.__tapframe?.isDemo` at run time.

3. **Remove it** from `dependencies` if it isn't needed.

A registry package whose shim isn't built yet (today: `react-native-purchases`,
`expo-apple-authentication`, `expo-sensors`, planned for M3.5) stops the build with
`No shim is available yet for: …` (exit 3); use `"mode": "noop"` until then.

## What the build does

Every step happens in the temporary copy `<project>/.tapframe/build-<id>/`, with `node_modules`
linked from the real project (a directory junction on Windows, a symlink elsewhere). Your project
stays untouched.

1. **Config override.** The web build must be a single page compiled for `/app`:
   - Only `app.json`: sets `expo.experiments.baseUrl = "/app"` and `expo.web.output = "single"`
     (inside `expo` when the file has one).
   - `app.config.{js,ts,cjs,mjs,cts,mts}`: renamed to `app.config.user.<ext>`, and a wrapper with the
     same name loads it (with the project's `@expo/require-utils`, as Expo does, falling back to
     `require`), calls it with Expo's context if it's a function, and sets the two fields on the
     result. ESM syntax for `.mjs`/`.mts` and in `"type": "module"` packages.
   - Neither: writes an `app.json` with the two fields.
2. **Metro override.** An existing `metro.config.*` is renamed to `metro.config.user.*` (or
   `getDefaultConfig(projectRoot)` from the project's `expo/metro-config` is used). A generated
   `metro.config.js` (`.cjs` in a `"type": "module"` package) keeps everything from your config and:
   - resolves every **shimmed module** (and its subpaths, e.g. `expo-file-system/legacy`) to the
     prebuilt shim file when `platform === 'web'`;
   - resolves requests **made from inside the shims folder as if from your project root**, so shims
     share your app's single copy of React (risk R2: without this, two React copies end up in the
     bundle);
   - adds the shims folder to `watchFolders`;
   - sends everything else to your own `resolveRequest`, or Metro's.
3. **Shim map.** `.tapframe/shim-map.json` maps each shimmed package to the absolute path of its
   prebuilt shim (`<CLI>/assets/rn-shims/<shim>.js`). A shim id without a prebuilt file stops the
   build (exit 3), naming the package and the `"mode": "noop"` fix.
4. **Environment.** `EXPO_PUBLIC_TAPFRAME=1`, `CI=1`, `NODE_ENV=production`.
5. **Export.** `npx expo export --platform web --output-dir .tapframe/out --clear` (20-minute
   timeout; output shown with `--verbose`). Failure → exit 5 with its last 40 lines.
6. **Verify.** `.tapframe/out/index.html` exists, and every `<script>`/`<link>` URL served by the
   build starts with `/app/` (absolute `http(s)://` and `data:` URLs are skipped). Otherwise exit 5
   with a hint about `baseUrl`.
7. **Status bar.** From the resolved Expo config: `androidStatusBar.barStyle` and
   `androidStatusBar.backgroundColor` when set; otherwise `userInterfaceStyle: "dark"` gives
   `light-content` on `#000000`; else `#ffffff` / `dark-content`. `statusBar` in
   `tapframe.config.json` overrides this.

App info comes from `npx expo config --json --type public`: `name`, `version` (default `1.0.0`), and
the id from `android.package`, then `ios.bundleIdentifier`, then `slug`.

## Detecting demo mode in your app

| Where      | How                                                          |
| ---------- | ------------------------------------------------------------ |
| Build time | `process.env.EXPO_PUBLIC_TAPFRAME === '1'` (inlined by Expo) |
| Run time   | `window.__tapframe?.isDemo === true`                         |

`window.__tapframe.manifest` gives the manifest, and `window.__tapframe.send(type, payload)` /
`on(type, fn)` are the raw bridge (shims use them for you).

A small helper keeps demo-only code in one place:

```ts
// src/demo.ts
export const isDemo = process.env.EXPO_PUBLIC_TAPFRAME === '1';
```

```tsx
import { isDemo } from './demo';

export function ConnectButton() {
  if (isDemo) return <Text>Bluetooth isn't available in the demo</Text>;
  return <Button title="Connect" onPress={startBluetoothScan} />;
}
```

## Monorepos

Expo apps inside an **npm, yarn, bun or pnpm workspace** build without extra setup. Run the
commands from the **app's folder**:

```sh
cd apps/mobile
npx tapframe doctor
npx tapframe build
```

What Tapframe does for you:

- **Finds the workspace** by looking upwards from the app for `pnpm-workspace.yaml` (`packages`) or a
  `package.json` with `workspaces` that lists the app. The package manager comes from the lockfile at
  the root.
- **Finds your packages like Node does:** in `apps/mobile/node_modules`, then each parent folder up
  to the workspace root (hoisted dependencies), following pnpm and npm links.
- **Configures Metro** for the build: the workspace's `node_modules` folders and its other packages
  (for example `packages/ui`) are added to `watchFolders` and `resolver.nodeModulesPaths`, so
  imports of workspace packages work.

```
my-repo/
├── package.json            { "workspaces": ["apps/*", "packages/*"] }
├── package-lock.json
├── node_modules/           ← hoisted dependencies: found
├── apps/
│   └── mobile/             ← run tapframe here
│       ├── package.json
│       └── tapframe.config.json
└── packages/
    └── ui/                 ← imported by the app: watched by Metro
```

If `doctor` says a package isn't installed, install it with the workspace's package manager at the
place the note names (usually the root): for example
`npm install react-dom react-native-web @expo/metro-runtime -w apps/mobile`.

Tested end to end with an npm workspace (`fixtures/expo-monorepo`). pnpm and yarn layouts are
covered by unit tests.

## Things handled for you

- `navigator.vibrate` (and React Native's `Vibration` through react-native-web) sends
  `haptics.impact`.
- `fetch`/XHR to APIs: answered by the service worker from the HAR; no shim needed.
- Mouse drag scrolls lists like a finger, with momentum; a drag isn't a tap.
- `localStorage`, `sessionStorage` and cookies are in memory per session.
- The look font replaces system font names (`-apple-system`, `Segoe UI`, `Roboto`, `Helvetica`,
  `Arial`…) with Roboto (Android look) or Inter (iOS look).

## Known risks and limits

- `expo-router` projects with `web.output: "static"` or `"server"` are forced to `single`; routes
  work through the service worker's fallback to `index.html`.
- Asset URLs can contain folder names from outside the project when `node_modules` is linked from
  elsewhere (SEC-R12; no file contents or usernames).
- Expo export takes about a minute for the default template (`--clear` every time).
- `Platform.OS` is `web` in a demo; patching it is out of scope.

## Common problems

| Symptom                                                 | Fix                                                                                            |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Expo needs Node ^22.13.0; you have 20.x`               | Switch Node (nvm, fnm, volta) for the build                                                    |
| `Missing for the web build: react-native-web…`          | `npx expo install react-dom react-native-web @expo/metro-runtime`                              |
| A module is blocking                                    | `"mode": "noop"`, guard it, or remove it                                                       |
| `The web build isn't served from /app/`                 | Remove your own `experiments.baseUrl` or web output overrides                                  |
| The app works in `expo start --web` but not in the demo | Check the browser console in the demo frame for 503s (unrecorded API calls) and CSP violations |

More in [Troubleshooting](troubleshooting.md).
