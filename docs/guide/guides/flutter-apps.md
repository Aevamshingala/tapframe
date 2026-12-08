---
title: Flutter apps
description: Building a Flutter app into a demo. Flutter versions and shim minimums, how dependencies are classified, what the build changes, essential flags, and known limitations.
order: 25
---

# Flutter apps

`@tapframe/adapter-flutter` is TypeScript that drives **your** Flutter SDK. It builds a release web
app for `/app/` with shimmed plugins swapped in through `dependency_overrides`.

## Requirements

| Requirement                                                          | If missing                                                                                            |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `pubspec.yaml` with `flutter: { sdk: flutter }` under `dependencies` | exit 3: no project found                                                                              |
| `flutter` on your `PATH`; `flutter --version --machine` returns JSON | exit 4: `Flutter SDK not found. Install it from flutter.dev and make sure 'flutter' is on your PATH.` |
| **Flutter 3.22 or newer**                                            | exit 4: `Tapframe needs Flutter 3.22 or newer; you have …`                                            |
| Each used shim's minimum Flutter / Dart (table below)                | exit 4 at build step 1, naming each plugin and the Flutter it needs                                   |
| Each essential build flag supported by your Flutter                  | exit 4, naming the flag and why it's needed                                                           |

Tested: Flutter **3.22.3** (Dart 3.4.4) and **3.50.1** (Dart 3.14.0). `fixtures/flutter-basic` and CI
use **3.50.1**.

## Flutter versions and shims

Each shimmed plugin has one shim, for its **current pub.dev major**. Each shim has a minimum
Flutter (Dart): its vendored release's `environment`, lowered to 3.22 / 3.4 only where the shim was
proven to resolve, analyze clean and pass its tests on 3.22.3.

| Plugin                        | Shim id          | Major | Needs Flutter (Dart) |
| ----------------------------- | ---------------- | ----- | -------------------- |
| `image_picker`                | `camera`         | 1.x   | 3.41 (3.11)          |
| `shared_preferences`          | `storage`        | 2.x   | 3.22 (3.4)           |
| `flutter_secure_storage`      | `secure-storage` | 11.x  | 3.32 (3.8)           |
| `path_provider`               | `filesystem`     | 2.x   | 3.22 (3.4)           |
| `flutter_local_notifications` | `notifications`  | 23.x  | 3.44 (3.12)          |
| `geolocator`                  | `location`       | 14.x  | 3.24 (3.5)           |
| `in_app_purchase`             | `purchases`      | 3.x   | 3.22 (3.4)           |
| `google_sign_in`              | `auth`           | 7.x   | 3.29 (3.7)           |
| `sign_in_with_apple`          | `auth`           | 8.x   | 3.44 (3.12)          |
| `share_plus`                  | `share`          | 13.x  | 3.38.1 (3.10)        |
| `local_auth`                  | `biometrics`     | 3.x   | 3.38 (3.10)          |
| `sensors_plus`                | `sensors`        | 7.x   | 3.19 (3.3)           |
| `vibration`                   | `haptics`        | 3.x   | 3.22 (3.4)           |

On Flutter 3.22 only **5 of the 13** can be used (`shared_preferences`, `path_provider`,
`in_app_purchase`, `sensors_plus`, `vibration`). `tapframe doctor` shows each shim's minimum as the
note (`shim needs Flutter 3.41.0 (Dart 3.11.0) or newer`) without checking your SDK;
`tapframe build` enforces it. Behaviour and options per plugin: [Shims](shims.md#flutter-plugin-map).

## How dependencies are classified

If `.dart_tool/package_config.json` is missing, scan first runs `flutter pub get` in a **temporary
copy** of `pubspec.yaml`, `pubspec_overrides.yaml` and `pubspec.lock` (relative `path:` dependencies
made absolute, the `flutter:` section dropped so code generation doesn't run), so your project is
never written to. Then for every **direct dependency** (`dependencies`, not `dev_dependencies`):

| #   | Rule                                                                                                                                               | Status                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 0   | SDK package (`flutter: { sdk: flutter }`, `flutter_localizations`…)                                                                                | `ignored`                          |
| 1   | In the shim registry and the major locked in `pubspec.lock` is supported. Note: the shim's minimum                                                 | `shimmed`                          |
| 2   | In the registry, but another major. Note: `tapframe supports image_picker 1.x; you have 0.8.x` (`0.x` majors use pub's caret rule: 0.8.9 is "0.8") | `blocking`                         |
| —   | In the registry, version unknown                                                                                                                   | `blocking` (run `flutter pub get`) |
| —   | Not in `package_config.json`, or its pubspec unreadable                                                                                            | `blocking` (run `flutter pub get`) |
| 3   | The package's own `pubspec.yaml` declares `flutter.plugin.platforms.web`                                                                           | `web`                              |
| 4   | A plugin (`flutter.plugin` present) without `web`                                                                                                  | `blocking`                         |
| 5   | Pure Dart package                                                                                                                                  | `web`                              |

**Your own override wins.** A registry plugin you override yourself (`dependency_overrides` in
`pubspec.yaml` or `pubspec_overrides.yaml`) skips rules 1–2; your override is checked with rules 3–5
and the note says `Your dependency_overrides entry is used, so tapframe doesn't shim it.`

There's no generic no-op shim for Flutter (Dart can't stand in for an arbitrary API the way a JS
`Proxy` can), so `"mode": "noop"` doesn't apply. A blocking plugin must be removed, replaced by one
with web support, or guarded with `Tapframe.isDemo` behind a conditional import.

## What the build does

Everything happens in `<project>/.tapframe/build-<id>/` (a copy without `build`, `.dart_tool`,
`android`, `ios`, …; Flutter doesn't link `node_modules`). Your project stays untouched.

**Before anything slow:** read `flutter --version --machine`, then `flutter build web -h` to learn
which flags this Flutter has.

### Step 1: Shim sources

For each shimmed plugin, `<CLI>/assets/dart-shims/<plugin>/v<major>/` is copied to
`.tapframe/shims/<plugin>/`. `<major>` follows pub caret semantics (`v1` for 1.1.2, `v0.8` for
0.8.9). Each shim folder is a Dart package **named like the plugin**, with the same public API.

Before anything is copied, each shim's pubspec `environment` floors (`flutter` and `sdk`) are
compared with your Flutter and Dart. A shim that needs newer stops the build with **exit 4**, naming
every such plugin and the Flutter (and Dart) it needs. A shimmed plugin with no shim folder stops it
with exit 3.

### Step 2: Overrides

Added to the copy's `pubspec.yaml`:

```yaml
dependency_overrides:
  image_picker:
    path: .tapframe/shims/image_picker
  shared_preferences:
    path: .tapframe/shims/shared_preferences
```

- Merged with any existing `dependency_overrides`; an existing override of the same package wins.
- If the project has a `pubspec_overrides.yaml` with its own `dependency_overrides`, pub uses that
  one instead, so the overrides are merged **there**.
- Relative `path:` dependencies (in `dependencies`, `dev_dependencies`, `dependency_overrides`, in
  both files) that point **outside** the project are rewritten to absolute paths (the workspace is
  two folders deeper); paths inside the project stay relative, to the copied package.
- Files are edited with the YAML document API and the **failsafe** schema, so comments and untouched
  values stay exactly as written (`version: 1.10` stays "1.10").

### Step 3: Fallback font (Flutter < 3.47 only)

Before 3.47, a `--no-web-resources-cdn` build still fetches its Roboto fallback from
`fonts.gstatic.com`; the runtime CSP blocks it and **no text renders**. So when your Flutter is below
3.47 and your `pubspec.yaml` declares no `Roboto` family, the CLI copies its `Roboto-Regular.ttf` to
`tapframe_fonts/` and adds:

```yaml
flutter:
  fonts:
    - family: Roboto
      fonts:
        - asset: tapframe_fonts/Roboto-Regular.ttf
```

After the build, the font's `LICENSE.txt` and `NOTICE.md` are copied next to it
(`build/web/assets/tapframe_fonts/`) because the font is redistributed to visitors (Apache-2.0 §4).
The font is Roboto 2.137, "Copyright 2011 Google Inc.", unmodified from the Flutter SDK. Flutter 3.47+
bundles Roboto itself in no-CDN builds, so nothing is added there.

### Step 4: Get packages

`flutter pub get` in the workspace (failure → exit 5 with its last 40 lines).

### Step 5: Build

```sh
flutter build web --release --base-href /app/ --dart-define=TAPFRAME=true --no-web-resources-cdn \
  [--wasm]              # only when flutter.wasm is true
  [--no-wasm-dry-run]   # only when this Flutter has it
```

20-minute timeout; output with `--verbose`; failure → exit 5 with its last 40 lines.

| Kind                                                                 | Flags                                                                                                                                                                                                                                                                                       | When your Flutter lacks it                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Essential** (the demo would be wrong or wouldn't start without it) | `--release`; `--base-href /app/` (the demo is served from `/app/`); `--dart-define=TAPFRAME=true` (the app and shims detect demo mode); `--no-web-resources-cdn` (otherwise the renderer is fetched from Google and blocked, so the app never starts); `--wasm` when `flutter.wasm` is true | The build **stops** with exit 4, naming each flag and why |
| **Optional**                                                         | `--no-wasm-dry-run` (only hides a build message)                                                                                                                                                                                                                                            | Left out, no warning                                      |

When `flutter build web -h` fails or lists no flags, the essential flags are passed as they are
(Flutter then rejects any it doesn't know, exit 5).

**Never passed:** `--web-renderer`. A forced `canvaskit` on 3.22 downloads CanvasKit from Google
despite `--no-web-resources-cdn`, and the app never starts.

**Dropped from the original design:** a generated entrypoint setting
`debugDefaultTargetPlatformOverride`. It stops release web builds from starting on both tested
versions (Spike 2). The phone look comes from the player's chrome only.

### Step 6: Remove Flutter's service worker

Only the runtime's `sw.js` may run. The CLI deletes `build/web/flutter_service_worker.js` and
removes the `serviceWorkerSettings` entry from the `_flutter.loader.load({...})` call in
`flutter_bootstrap.js` (and in a custom `index.html` with an inlined loader). Flutter's own
`flutter.js` is left alone. It warns when no loader call is found, the pre-3.22 `loadEntrypoint` is
used, or `serviceWorkerSettings` remains (e.g. passed as a variable).

### Steps 7–8: Status bar and output

The adapter returns `#ffffff` / `dark-content`; `statusBar` in `tapframe.config.json` overrides it.
The web build in `build/web` is what gets packed.

App info: `name` and `version` from `pubspec.yaml` (default `1.0.0`); id from the first literal
`applicationId` in `android/app/build.gradle.kts` or `build.gradle` (comments ignored, values with
variables skipped), else the pubspec `name`.

## Detecting demo mode in your app

Add the optional in-app package (in Phase 1, by path from the monorepo):

```yaml
dependencies:
  tapframe_flutter:
    path: ../tapframe/dart/tapframe_flutter
```

```dart
import 'package:tapframe_flutter/tapframe_flutter.dart';

if (Tapframe.isDemo) {
  // demo-only behaviour
}
```

`Tapframe.isDemo` is `const bool.fromEnvironment('TAPFRAME')`, set by `--dart-define=TAPFRAME=true`.
Being a constant, code behind `if (Tapframe.isDemo)` is removed from normal builds.

## Things handled for you

- Mouse input becomes **touch** pointer events, so lists drag-scroll in desktop browsers (Flutter
  only drag-scrolls on touch). See the spec's "Client script" section.
- Flutter's `HapticFeedback` on web calls `navigator.vibrate`, which client.js turns into
  `haptics.impact`.
- `package:http` / `dio` calls are answered from the HAR by the service worker.
- The URL strategy: use the path URL strategy if you want `exclude` and routes to match paths
  (the fixture does).

## Known limitations

- **Non-Latin scripts and emoji:** Flutter fetches Noto fallback fonts from Google, which the
  runtime blocks, so such text may not render. Only Latin text was tested.
- **Size:** a 3.50.1 build is about 14.5 MB packed (42 MB unpacked), over the 10 MB warning. 8.6 MB
  are `*.symbols` files and 16.5 MB are renderer variants a non-`--wasm` build likely doesn't load
  (not verified). Trimming is a later, approved task (M2.1-h); nothing is removed without proof.
- **First load:** 3.50.1 takes about 4 s to Flutter's first frame (goal 3 s); `app.started` arrives
  0.6–1.4 s before the first frame. Recorded as a performance gap (M2.1-g).
- **Build time:** about 4 minutes for a small app (scan's temp-copy `pub get`, the workspace
  `pub get` and the release build).
- **Pub workspaces** (`resolution: workspace`) aren't supported; path dependencies inside excluded
  top-level folders (`build`, `android`, `ios`, …) aren't copied.
- `pubspec_overrides.yaml` handling is unit-tested only.
- Flutter versions that still have `--web-renderer` (3.22.3) use the **HTML renderer** on Android
  phone user agents unless told otherwise (text in the host's system font).
- `--wasm` builds are untested.
- Real Flutter apps beyond the fixture and the Spike 2 app haven't been checked yet (D7, M3.7).

## Testing your app with the fixture approach

`fixtures/flutter-basic` keeps Flutter's semantics tree on (`ensureSemantics()`) and tags widgets
with `Semantics(identifier:)`, so Playwright finds them by the `flt-semantics-identifier` attribute.
Use the same technique if you write browser tests for a Flutter demo (a canvas app has no DOM
otherwise).
