# Tapframe — Build Spec (for the IDE)

Nov 20, 2026 · @Team Vq

## Purpose, scope and rules

This spec is the single source of truth for building Tapframe. Give it to the coding assistant at the start of every session. Build exactly what is here, in the milestone order of the Milestones section, and nothing else.

**Goal.** A developer runs one command on their Expo or Flutter project and gets one `.tapframe` file. Any website shows that app live inside a phone frame with one `<script>` tag and one `<tap-frame>` tag. Everything runs in the visitor's browser; there are no app servers.

**Scope.** Phase 1 builds the heart of the product and proves it works end to end on a developer's own machine. The business features listed under "Later" start only after Phase 1's final acceptance check passes.

**Phase 1: Core (build now)**

- `tapframe` CLI: `init`, `doctor`, `build`, `preview`, `record`
- Adapters: Expo / React Native (Milestone 1), Flutter (Milestone 2)
- Shims for every native feature in the Shims section
- `.tapframe` file format v1
- Runtime: `runtime.html`, service worker and client script, served locally by `tapframe preview` (or any static server on a second origin)
- Player web component with phone frames, touch input and controls
- React wrapper
- Fixture apps, unit tests and end-to-end tests
- Used inside the monorepo and linked locally; nothing published

**Later: Business (do not build until told to)**

- Publishing to npm, pub.dev, Homebrew and Scoop; standalone CLI binaries
- Deploying the runtime to `run.tapframe.dev` and the player to `cdn.tapframe.dev`
- Hosted product: dashboard, API, `tapframe publish` and `tapframe login`, hosted demo ids, allowed domains, analytics, billing, branding badge
- WordPress plugin, landing page, launch

Sections marked "not built yet" stay in this spec for reference so Phase 1 code doesn't block them, but none of that code is written in Phase 1.

**Out of scope entirely: never build these unless the spec is changed**

- Streaming, cloud phones, emulators, redroid, WebRTC, Mac hosts
- Support for native Android XML-view apps or Swift / UIKit apps
- Converting `.apk` or `.ipa` files
- Server-side rendering of apps; any server that runs app code
- Platform.OS patching in React Native (parked)
- Compose Multiplatform and Unity adapters (later)

**Rules for the AI assistant**

1. Work one milestone at a time. Don't start a task until the previous task's acceptance check passes.
2. If something isn't in this spec, stop and ask. Don't invent features, settings or packages.
3. Every new dependency needs a reason in the PR description. Prefer zero-dependency code in the player and runtime packages.
4. Every package has tests. A task is done only when `pnpm test` and `pnpm typecheck` pass.
5. Never change a shared contract (manifest, bridge messages, file layout) without updating the Shared contracts section and the zod schemas together.
6. Never touch the developer's real project files. All builds happen in a temporary copy.
7. Keep the player under 40 KB gzipped and the runtime client under 15 KB gzipped. CI enforces both.
8. Write user-facing messages (CLI output, errors) in plain English with a fix suggestion.
9. Use the names in this spec exactly: package names, file names, message types, CSS custom properties.

**Glossary**

| Term | Meaning |
| --- | --- |
| Host page | The developer's website page that contains `<tap-frame>` |
| Player | The `<tap-frame>` web component running in the host page |
| Runtime origin | Our static site on a separate domain (`run.tapframe.dev`) that runs apps in a sandboxed iframe |
| App frame | The iframe document where the compiled app runs |
| Client script | Our small script injected into the app frame (bridge, touch emulation, network replay hooks) |
| Shim | A stand-in for a native module with the same API |
| Seed | Demo data packed in the file: storage snapshot and recorded network responses |
| Session | One visitor playing one demo, from load to reset |

## System architecture

The host page only draws the phone and relays messages. All app code runs inside a sandboxed iframe on our runtime origin, served by a service worker from the unpacked file. Build-time pieces (CLI, adapters, shims) produce the file; run-time pieces (player, runtime, client script) play it.

&#91;embedded content: play session · host page, runtime origin, 5 steps\]

| Piece | Runs | Built in |
| --- | --- | --- |
| CLI + adapters | Developer's computer, once per build | Phase 1: Milestones 1 and 2 |
| Shims | Compiled into the app bundle | Phase 1: Milestones 1 and 2 |
| Player | Host page | Phase 1: Milestone 1 |
| Runtime (runtime.js, sw.js) | Runtime origin iframe (local preview server in Phase 1) | Phase 1: Milestone 1 |
| Client script | App frame, before app code | Phase 1: Milestone 1 |
| Hosted API + dashboard | Vercel + Supabase | later |

## Tech stack and repo layout

One pnpm + Turborepo monorepo holds every package. TypeScript strict mode everywhere except the Dart shims.

**Tooling**

| Area | Choice | Notes |
| --- | --- | --- |
| Package manager | pnpm 10 workspaces | `pnpm-workspace.yaml` lists `packages/*` and `apps/*`; `fixtures/*` are standalone apps with their own lockfiles (npm for Expo), built by the CLI like a user's project. Root `package.json` pins `"packageManager": "pnpm@10.x"` and lists packages allowed to run install scripts in `pnpm.onlyBuiltDependencies` (esbuild etc.) |
| Task runner | Turborepo | Pipelines: `build`, `test`, `typecheck`, `lint`, `size` |
| Language | TypeScript 5.x, `strict: true` | Shared `tsconfig.base.json` |
| Node | 20 LTS minimum | `engines` field in every package |
| Bundling libraries | tsup (ESM + CJS) | Player also builds an IIFE for the CDN |
| Unit tests | Vitest | jsdom for player, node for CLI |
| E2E tests | Playwright (Chromium, Firefox, WebKit) | Uses `fixtures/` apps |
| Lint / format | ESLint (flat config) + Prettier | Pre-commit with lint-staged, installed by simple-git-hooks |
| Schemas | zod 4 | Single source for manifest and bridge types. Objects with defaults use `.prefault({})` so nested defaults apply. Runtime and player may use `zod/mini` if the size budget needs it: `@tapframe/schema/mini` exports `ManifestMini` and `HashesMini`, and a test proves they accept, reject and default exactly like the main schemas |
| Zip | fflate | Same library in CLI and runtime |
| Process spawning | execa | Runs `npx expo` and `flutter` |
| CLI framework | citty | Chosen in Milestone 0; don't mix |
| Terminal output | picocolors + a tiny spinner | No heavy UI libraries |
| Standalone binaries | `bun build --compile` | macOS arm64/x64, Linux x64/arm64, Windows x64 (not built yet) |
| Versioning | Changesets | One changeset per user-visible change |
| Dashboard (not built yet) | Next.js App Router on Vercel, Supabase (Auth, Postgres, Storage, Edge Functions) |  |
| Runtime + CDN hosting | Cloudflare Pages (`run.tapframe.dev`, `cdn.tapframe.dev`) | Static only (not built yet) |

**Repo layout**

```
tapframe/
├── packages/
│   ├── schema/              # zod schemas + TS types: manifest, bridge messages, devices
│   ├── core/                # pack/unpack .tapframe, hashing, config loading, temp workspace
│   ├── cli/                 # `tapframe` command (bin), wires adapters + core
│   ├── adapter-expo/        # Expo / React Native adapter
│   ├── adapter-flutter/     # Flutter adapter (TS code that drives the Flutter toolchain)
│   ├── shims-react-native/  # @tapframe/shims-react-native (one entry per shimmed module)
│   ├── bridge-client/       # tiny lib shims import to talk to the player
│   ├── runtime/             # static site: runtime.html, runtime.js, sw.js, client.js
│   ├── player/              # <tap-frame> web component
│   ├── devices/             # device presets JSON + SVG frame drawings
│   └── react/               # @tapframe/react wrapper
├── dart/
│   ├── tool/                # vendor.json + vendor.mjs, sync-bridge.mjs, check.mjs (M2.4)
│   ├── tapframe_shims/      # one Dart package per plugin and major (<plugin>/v<major>/), shipped in the CLI
│   └── tapframe_flutter/    # optional in-app package (Tapframe.isDemo)
├── apps/
│   ├── docs/                # docs site (later)
│   ├── playground/          # local test page for the player
│   └── dashboard/           # hosted product (not built yet)
├── fixtures/
│   ├── expo-basic/          # Expo app using every shimmed module
│   ├── flutter-basic/       # Flutter app using every shimmed plugin
│   └── next-basic/          # Next.js App Router page for @tapframe/react (Milestone 3)
├── wordpress/tapframe/      # WordPress plugin (not built yet)
├── turbo.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

**npm names** (confirm each name is free on npm and pub.dev before publishing)

| Folder | Published name |
| --- | --- |
| `packages/cli` | `tapframe` |
| `packages/schema` | `@tapframe/schema` |
| `packages/core` | `@tapframe/core` |
| `packages/adapter-expo` | `@tapframe/adapter-expo` |
| `packages/adapter-flutter` | `@tapframe/adapter-flutter` |
| `packages/shims-react-native` | `@tapframe/shims-react-native` |
| `packages/bridge-client` | `@tapframe/bridge-client` |
| `packages/player` | `@tapframe/player` |
| `packages/react` | `@tapframe/react` |
| `packages/runtime` | not published; deployed to `run.tapframe.dev` later |
| `dart/tapframe_shims` | not published on its own; shipped inside the CLI as `assets/dart-shims/` (see Release › pub.dev) |
| `dart/tapframe_flutter` | `tapframe_flutter` (pub.dev) |

## Shared contracts

These contracts live in `packages/schema` as zod schemas, and every other package imports types from there. Change them only together with this section.

### File layout

A `.tapframe` file is a zip (DEFLATE, created with fflate). Paths are POSIX, UTF-8, no leading slash.

```
manifest.json          required
app/index.html         required; the compiled web build lives under app/
app/**                 all build assets, paths relative to app/ (app fonts live here too)
seed/storage.json      optional; key/value snapshot for storage shims
seed/network.har       optional; recorded HTTP responses (HAR 1.2)
seed/files/**          optional; sample photos etc. used by shims
poster.webp            optional; 412×915-ish still shown before start
hashes.json            required; sha256 of every other file
```

Rules: max file size 50 MB (CLI warns over 10 MB); no symlinks; no paths containing `..`; `manifest.json` must be the first zip entry so the runtime can read it before unzipping the rest.

`hashes.json` shape: `{ "<zip path>": "<lowercase hex sha256>" }` with one entry for every file in the zip except `hashes.json` itself, including `manifest.json` (zod: `Hashes`). Every file must have a hash and every hash must have a file. The 50 MB limit applies to the whole `.tapframe` file.

Zip-bomb limits, checked by readers (`@tapframe/core/zip`, used by the CLI and bundled into the runtime) first against the sizes declared in the zip central directory, before decompressing anything, and again against the actual bytes while decompressing: at most 20,000 entries, at most 100 MB uncompressed per entry, at most 200 MB uncompressed in total. An entry whose actual size differs from its declared size, or any limit violation, is an `integrity` error. Only stored and DEFLATE entries are accepted; no ZIP64 or encryption (`unsupported-format`).

`seed/storage.json` shape: `{ "localStorage": {}, "storage": {}, "secureStorage": {} }`, each an optional string → string map. `localStorage` seeds the client script's in-memory `localStorage`; `storage` seeds the `storage` shim; `secureStorage` seeds the `secure-storage` shim.

Look fonts (Roboto for the Android look, Inter for the iOS look) are not in the file; they ship with the runtime at `/__tapframe/fonts/`.

### manifest.json (format 1)

```ts
// packages/schema/src/manifest.ts (zod 4)
export const Manifest = z.object({
  format: z.literal(1),
  id: z.string().regex(/^[a-z0-9_.-]+$/i),            // e.g. com.vaqnova.mommycolor
  name: z.string().min(1).max(60),
  version: z.string(),                                  // app version, free text
  buildId: z.string(),                                  // unique per build, e.g. ULID
  createdAt: z.iso.datetime(),
  cliVersion: z.string(),
  framework: z.enum(['expo', 'react-native', 'flutter']),
  runtime: z.literal('web'),                            // reserved for future values
  entry: z.literal('app/index.html'),
  basePath: z.literal('/app/'),                         // the build is compiled for this path
  device: z.object({
    preset: z.string(),                                 // key in devices.json
    orientation: z.enum(['portrait', 'landscape']).default('portrait'),
  }),
  platformLook: z.enum(['android', 'ios']),
  statusBar: z.object({
    style: z.enum(['dark-content', 'light-content']),
    background: z.string(),                             // CSS color
  }),
  shims: z.record(z.string(), z.object({
    shim: z.string(),                                   // shim id, e.g. 'camera'
    mode: z.string().optional(),                        // e.g. 'sample-photo'
    options: z.record(z.string(), z.unknown()).optional(),
  })),
  seed: z.object({
    storage: z.string().optional(),                     // path in zip
    network: z.string().optional(),
    networkPolicy: z.enum(['replay-only', 'replay-then-live', 'live']).default('replay-only'),
    liveHosts: z.array(z.string()).default([]),         // allowed when policy allows live
    ignoreParams: z.array(z.string()).default(['_', 't', 'timestamp', 'cacheBust']), // dropped from HAR keys
  }).prefault({}),
  session: z.object({
    maxMinutes: z.number().int().min(1).max(60).default(10),
  }).prefault({}),                                      // every reload starts a fresh session
  startPath: z.string().default('/'),                   // route the app opens on
  exclude: z.array(z.string()).default([]),             // copied from config; matching rule in Client script
  poster: z.string().optional(),
});
```

### Bridge messages

All messages are `postMessage` envelopes. The player only accepts messages whose `event.source` is its own iframe's `contentWindow` and whose `event.origin` is the runtime origin. The runtime and client only accept messages from `window.parent` with the expected `type` prefix.

```ts
// packages/schema/src/bridge.ts
export type Envelope<T extends string, P> = {
  tapframe: 1;
  type: T;
  id: string;            // nanoid; replies reuse it
  replyTo?: string;
  payload: P;
};
```

| Type | Direction | Payload | Reply |
| --- | --- | --- | --- |
| `runtime.ready` | runtime → player | `{ runtimeVersion }` | none |
| `runtime.load` | player → runtime | `{ file: ArrayBuffer, sessionId, device, platformLook, startPath? }` (file transferred). `sessionId` matches `^[A-Za-z0-9_-]{16,128}$` and is generated by the player with `crypto.getRandomValues`; `startPath` overrides the manifest's; `device` and `platformLook` are passed to `session.js` for information only | `runtime.loaded` or `runtime.error` |
| `runtime.loaded` | runtime → player | `{ manifest }` | none |
| `runtime.error` | runtime → player | `{ code, message }` | none |
| `runtime.connect` | tab shell ↔ player (new-tab fallback only) | tab → player: `{}` (hello, posted to `window.opener`). Player → tab: `{ camera?: boolean }` with one `MessagePort` transferred, posted to the runtime origin | none |
| `runtime.close` | player → tab shell (new-tab fallback only, over the port) | `{}`: the demo stopped; the tab removes it and closes itself | none |
| `app.started` | client → player | `{ path, appBootMs? }` (`appBootMs`: ms from the app page's navigation start, the app-boot phase of the first-load breakdown) | none |
| `app.route` | client → player | `{ path }` | none |
| `system.back` | player → client | `{}` | none |
| `system.navigate` | player → client | `{ path }` | none |
| `system.reset` | player → client | `{}` | none; the next `runtime.ready` acknowledges it (see Player `restart()`) |
| `haptics.impact` | client → player | `{ style: 'light'\|'medium'\|'heavy' }` | none |
| `haptics.notify` | client → player | `{ type: 'success'\|'warning'\|'error' }` | none |
| `notification.show` | client → player | `{ title, body, icon? }` | none |
| `share.open` | client → player | `{ title?, text?, url? }` | `{ action: 'shared'\|'dismissed' }` |
| `purchase.sheet` | client → player | `{ productId, title, price }` | `{ result: 'purchased'\|'cancelled' }` |
| `biometric.prompt` | client → player | `{ reason }` | `{ success: boolean }` |
| `camera.capture` | client → player | `{ source: 'camera'\|'library' }` | `{ ok: true }` (the shim supplies the photo) |
| `toast.show` | client → player | `{ text }` | none |
| `location.icon` | client → player | `{ active: boolean }` | none |
| `analytics.event` | client → player | `{ name, props? }` | none |

`runtime.loaded` and `runtime.error` are events (no `replyTo`); the player ties them to its own iframe by `event.source`. A reply envelope has the same `type` as its request, its own `id`, and `replyTo` set to the request's `id`. Messages without `replyTo` are requests or events. Replies are matched to pending requests **only** by `replyTo`, never by `type`; a reply whose `replyTo` matches no pending request is ignored.

Replies time out after 60 s and resolve as dismissed or cancelled: `share.open` → `{ action: 'dismissed' }`, `purchase.sheet` → `{ result: 'cancelled' }`, `biometric.prompt` → `{ success: false }`, `camera.capture` → `{ ok: true }` (its only value).

**New-tab fallback (SEC-R11).** Demo code never gets a reference to the host page. `runtime.html` opened as a top-level window with an opener becomes a **tab shell**: it posts `runtime.connect` `{}` to `window.opener`; the player accepts it only when `event.source` is the popup it opened and `event.origin` is the runtime origin, and answers with `runtime.connect` `{ camera }` and a `MessagePort` (posted to the runtime origin). The shell accepts only that answer from its opener, then sets `window.opener = null` (if it stays non-null, it reports `runtime.error` `sw-unavailable` over the port and runs nothing) and only then creates a same-origin iframe running the normal `runtime.html`, with the player's sandbox and `allow="camera"` or `allow="camera 'none'"`. From then on the shell relays messages between the port and that iframe (only from the iframe's window at the runtime origin), and the player sends and accepts everything over the port only; it never posts to the tab's window again, so no message event in the tab carries a reference to the host. The runtime and client never use `window.opener`: they talk to `window.parent` (the shell), and `playerOrigin` is the runtime origin. `stop()` and the session timer send `runtime.close` over the port; the tab ends the demo and closes itself (the host can't, once the opener is severed). No connect within 10 s → the shell severs the opener and runs nothing. Without `MessageChannel` the player doesn't offer the fallback. Subject to Spike 3.

**Worker → client.** Not a bridge message: the service worker talks to the app frame with `Client.postMessage({ tapframe: 1, type: 'network.miss', payload: { url } })`. The client forwards it to the player as `analytics.event` `{ name: 'network.miss', props: { url } }`.

### Device presets

`packages/devices/devices.json`. Sizes are CSS pixels of the visible app area including status bar; verify against real devices in Milestone 1.

| Key | Look | Width | Height | Status bar | Bottom bar | Corner radius |
| --- | --- | --- | --- | --- | --- | --- |
| `pixel-8` | android | 412 | 915 | 24 | 16 (gesture, default) | 32 |
| `galaxy-s24` | android | 360 | 780 | 24 | 16 | 28 |
| `iphone-16` | ios | 393 | 852 | 54 | 34 | 55 |
| `iphone-se` | ios | 375 | 667 | 20 | 0 | 0 |

Each preset in `devices.json` also stores its frame geometry: `frameWidth` and `frameHeight` (outer size of the drawn phone in CSS px) and `screenOffset` (`{ x, y }`, top-left of the screen area inside the frame). The player's stage size and scaling use these. Android presets default to gesture navigation; the player's `nav` attribute switches to the 3-button nav bar (a presentation setting, not in the manifest).

Frame drawings are generic SVG phone shapes we draw ourselves. Never use Apple, Google or Samsung logos or trademarked artwork.

## CLI package

`packages/cli` exposes the `tapframe` binary. It loads config, picks an adapter, runs it in a temporary workspace and calls `@tapframe/core` to pack the file.

### Commands

| Command | Phase | Behavior | Key flags |
| --- | --- | --- | --- |
| `tapframe init` | 1 | Detect framework (ask adapters' `detect()` in order: expo, react-native, flutter). Write `tapframe.config.json` with defaults. Add `.tapframe/` and `dist/*.tapframe` to `.gitignore`. Never overwrite an existing config without `--force` | `--force`, `--device`, `--look` |
| `tapframe doctor` | 1 | Run the adapter's `scan()`. Print each dependency as works on web, shimmed, or blocking, with its note when it has one (a Flutter shim's note is the Flutter and Dart it needs: `shim needs Flutter 3.41.0 (Dart 3.11.0) or newer`). Scan only: doctor doesn't compare that with the installed SDK; `tapframe build` does (Flutter adapter › build step 1; DECISIONS M2.4-h). Exit 1 if any blocking item exists, else 0. No Expo, React Native or Flutter project in the current folder → exit 3. `--json` prints `{ framework, modules: ModuleReport[], blocking }` on stdout and sends every other message to stderr | `--json` |
| `tapframe build` | 1 | Full pipeline below. Prints output path and size | `--out <dir>`, `--device`, `--look`, `--zip-ext`, `--keep-temp`, `--verbose` |
| `tapframe preview` | 1 | Build (or use `--file`, checked like the runtime checks it), start a local server on port 4280 serving the playground page (with its `runtime-origin` pointed at the runtime server) and the demo at `/demo.tapframe`, and a second server on the next port (4281) acting as the runtime origin. Open the browser (with `?device=` / `?look=` when `--device` / `--look` are given: the phone shown, no rebuild; the playground also shows every control, including the device menu). `--port` sets the playground port; the runtime always uses the next one, and a taken port is an error (exit 2) naming which server it was for, never a silent switch to another port | `--file <path>`, `--no-open`, `--port`, `--device`, `--look` |
| `tapframe record` | 1 (Milestone 3) | Start the app's own web dev server (adapter `devServer`) behind a recording proxy on 127.0.0.1 and save the responses from `--hosts` to `seed.network` (default `seed/network.har`, HAR 1.2), cleaned and scanned as in build step 8. See Recording | `--hosts <list>` (required), `--port` (default 4290), `--force`, `--append`, `--no-open` |
| `tapframe serve-runtime` | 1 | Serve only the runtime files on a given port, so a developer can test a demo on their own local site | `--port` (default 4281) |
| `tapframe publish` | 2: don't build | Upload to the hosted product; print embed code | `--project <slug>` |
| `tapframe login` | 2: don't build | Browser-based login for publish |  |
| `tapframe --version`, `--help` | 1 | Standard |  |

### tapframe.config.json

```ts
export const Config = z.object({
  $schema: z.string().optional(),
  name: z.string().optional(),            // defaults to app.json / pubspec name
  id: z.string().optional(),              // defaults to bundle id / package name
  device: z.string().default('pixel-8'),
  look: z.enum(['android', 'ios']).default('android'),
  startPath: z.string().default('/'),
  statusBar: z.object({ style: z.enum(['dark-content','light-content']), background: z.string() }).optional(),
  shims: z.record(z.string(), z.object({ mode: z.string().optional(), options: z.record(z.string(), z.unknown()).optional() })).default({}),
  seed: z.object({
    storage: z.string().optional(),       // path to JSON file in the project
    files: z.string().optional(),         // folder of sample files
    network: z.string().optional(),       // path to HAR
    networkPolicy: z.enum(['replay-only','replay-then-live','live']).default('replay-only'),
    liveHosts: z.array(z.string()).default([]),
    ignoreParams: z.array(z.string()).default(['_', 't', 'timestamp', 'cacheBust']),
  }).prefault({}),
  session: z.object({ maxMinutes: z.number().int().min(1).max(60).default(10) }).prefault({}),
  exclude: z.array(z.string()).default([]), // routes the player should block; copied to the manifest
  poster: z.string().optional(),            // project-relative image path; absent → no poster packed
  flutter: z.object({ wasm: z.boolean().default(false) }).prefault({}),
});
```

### Build pipeline (`tapframe build`)

1. Load and validate config. Errors print the field path and a fix.
2. Detect framework and load the adapter: the Expo adapter (Expo, then React Native) first, then Flutter; `doctor`, `preview` and `init` use the same order (DECISIONS M2.3-f).
3. Create a temp workspace at `<project>/.tapframe/build-<buildId>/` (inside the project so relative paths and tooling work). Copy the project into it, excluding `node_modules`, `.git`, `build`, `dist`, `.dart_tool`, `ios`, `android`, `.tapframe`. Symlink `node_modules` from the real project (Expo only; a junction on Windows).
4. `adapter.scan()` and stop with exit code 3 if any blocking module has no shim.
5. `adapter.build(ctx)` returns `{ webDir, statusBar? }`.
6. Run `core.injectClient(webDir)`: add `<script src="/__tapframe/session.js"></script><script src="/__tapframe/client.js"></script>` as the first scripts in `index.html`, in that order. The runtime serves both paths; they're not inside the zip (see Runtime origin).
7. Copy seed files, and the poster when `config.poster` is set (otherwise no poster is packed and the player shows its generic screen).
8. Write `manifest.json` (copying `exclude` and `seed.ignoreParams` from the config) and `hashes.json`, then zip with `manifest.json` first. `core.pack` first cleans the seeds (SEC-R3): the HAR at `seed.network` loses the request and response headers `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`, `Set-Cookie2` and API-key/token headers (`X-Api-Key`, `Api-Key`, `x-goog-api-key`, `X-Auth-Token`, `X-Access-Token`, `X-Amz-Security-Token`, `X-Client-Secret`, …), and every HAR `cookies` list is emptied. The HAR and `seed.storage` are then scanned for potential secrets (JWTs, bearer/basic credentials, private keys, AWS/Google/GitHub/Slack/Stripe key formats, credentials in URLs, secret-like query parameters, form fields, JSON keys and header names). The build prints one warning per finding with the file, entry, field and origin + path only; **values are never printed**. A HAR that isn't valid JSON can't be cleaned, so the build stops (`invalid-seed`, exit code 2).
9. Write to `dist/<id>-<version>-<shortBuildId>.tapframe` (or `.tapframe.zip` with `--zip-ext`).
10. Delete the temp workspace unless `--keep-temp` (retrying briefly on Windows file locks; if it still can't be deleted, warn with its path rather than fail a finished build).

The checks in steps 1, 2 and 4, the app info and the seed paths run before the workspace is created, so mistakes fail in seconds and nothing is copied for a build that can't succeed.

### Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | Doctor found blocking items |
| 2 | Invalid config or arguments |
| 3 | Unsupported project or module |
| 4 | Framework toolchain missing (Node, Expo CLI, Flutter SDK) |
| 5 | Framework build failed (show last 40 lines of its output) |
| 10 | Unexpected error (print stack only with `--verbose`) |

### Recording (`tapframe record`)

DECISIONS M3.2-a…h.

1. `--hosts` (required): hosts, host:port or http(s) origins, comma- or space-separated; no wildcards. Only these hosts are recorded.
2. Before anything starts: config, then the target `seed.network` (default `seed/network.har`) must be inside the project (also through linked folders) and not a link or folder. If it exists, exit 2 unless `--force` (replace) or `--append` (add after its entries). Then the framework, the toolchain (exit 4) and the adapter's `devServer` (none → exit 3).
3. The dev server runs on a free 127.0.0.1 port; a proxy on 127.0.0.1:`--port` (default 4290; taken → exit 2) forwards to it (HTTP and WebSocket) and adds `<script src="/__tapframe_record/<token>/recorder.js">` first in each HTML page (`Cache-Control: no-store`). No answer within 10 minutes, or the dev server exits first → exit 5 with its last 40 lines.
4. The developer opens the proxy URL. The recorder wraps `fetch` and `XMLHttpRequest`; for listed hosts it posts what the browser received (after CORS) to `/__tapframe_record/<token>/report`. The app's API requests go to the real host unchanged (no MITM, no certificates). The proxy accepts only its own Host, same-origin JSON POSTs and the session token.
5. The CLI checks every report again (listed host, field types, sizes) and keeps only Content-Type and Accept from the request. Skipped with a warning: opaque responses, bodies over 10 MB, failed requests, statuses outside 200–599, and POST/PUT/PATCH bodies replay can't key (multipart, streams, non-UTF-8 bytes). Limits: 5000 responses, 100 MB.
6. Stop with Ctrl+C, SIGTERM or `q` + Enter (a dev server that exits by itself also stops recording). The responses are compacted (identical responses at the end of a request key's list are dropped; same replay), cleaned and scanned as in build step 8 (warnings never print values), and written atomically. A new file never replaces one created meanwhile (saved as `<name>.recorded-<time>.har`). Nothing recorded → nothing written. Exit 0.

### Adapter interface

```ts
export interface Adapter {
  id: 'expo' | 'react-native' | 'flutter';
  detect(projectDir: string): Promise<boolean>;
  checkToolchain(projectDir: string): Promise<{ ok: boolean; message?: string }>; // the project's installed expo sets the Node range
  readAppInfo(projectDir: string): Promise<{ name: string; id: string; version: string }>;
  devServer?(projectDir: string, opts: { port: number }): DevServerCommand; // tapframe record (M3.2-e): listens on 127.0.0.1:port only. Expo: `npx expo start --web --localhost --port <port>` with BROWSER=none; Flutter: `flutter run -d web-server --web-hostname 127.0.0.1 --web-port <port>`
  scan(projectDir: string, config?: Config): Promise<ModuleReport[]>; // config: shims.<pkg>.mode 'noop' (scan rule 4)
  build(ctx: BuildContext): Promise<BuildOutput>;
}

export type ModuleReport = {
  name: string;                 // package name
  status: 'web' | 'shimmed' | 'blocking' | 'ignored';
  shim?: string;                // shim id
  note?: string;
};

export type BuildContext = {
  projectDir: string;           // real project (read only)
  workDir: string;              // temp copy (writable)
  config: Config;
  buildId: string;
  log: Logger;
};

export type BuildOutput = {
  webDir: string;               // folder containing index.html built for basePath /app/
  statusBar?: { style: 'dark-content' | 'light-content'; background: string };
};
```

## Expo / React Native adapter

`packages/adapter-expo` builds Expo projects (and bare React Native projects that have `react-native-web` set up) into a single-page web app served from `/app/`, with native modules swapped for shims.

### detect

`package.json` has `expo` in `dependencies` → `expo`. Else `react-native` and `react-native-web` → `react-native`. Else false.

Bare React Native is supported only when the `expo` package is installed, because the build runs `npx expo export`. Without it, exit 3 with: `This React Native project doesn't have the 'expo' package, which Tapframe needs to build for web. Install expo in the project, then run tapframe build again.`

### checkToolchain

- Node: read the `engines.node` range from the project's installed `expo` package (`expo/package.json` resolved from the project) and check `process.version` against it; if the field is missing, require `>=20`. On failure, exit 4 with the required range and a fix (for example `Expo needs Node ^22.13.0; you have 20.11.0. Install a matching Node version and run tapframe build again.`). Expo SDK 58 needs `^22.13`.
- `npx expo --version` succeeds inside the project (Expo CLI is local to the project).
- `react-dom`, `react-native-web` and `@expo/metro-runtime` resolve from the project root (`require.resolve('<pkg>/package.json', { paths: [projectDir] })`), not by reading `package.json`; `@expo/metro-runtime` is often installed only as an indirect dependency. If any fails, exit 4 with: `Run: npx expo install react-dom react-native-web @expo/metro-runtime`. Never install into the real project automatically.

### readAppInfo

Run `npx expo config --json --type public` in the project and read `name`, `version`, then `android.package` or `ios.bundleIdentifier` or `slug` for the id.

### scan

For every entry in `dependencies`:

Packages are looked up like Node does: `node_modules/<pkg>` in the app folder, then each parent folder up to the workspace root when the app is in a monorepo (see Monorepos), following pnpm/npm links (junctions on Windows). `NODE_PATH` and Node's global folders are never used. A package that isn't installed gets a note naming the folder to install from (the workspace root and its package manager in a monorepo).

1. In the shim registry (`src/registry.ts`, maps package name → shim id) → `shimmed`; with `shims: { "<pkg>": { "mode": "noop" } }` in the config, `shimmed` with the generic no-op shim instead (for a registry package whose shim isn't built yet).
2. In the web allowlist (`src/web-allowlist.json`, e.g. `react-native-svg`, `react-native-reanimated`, `react-native-gesture-handler`, `react-native-safe-area-context`, `expo-router`, `expo-font`, `expo-linear-gradient`, `expo-image`, `expo-constants`, `expo-status-bar`, `react-native-worklets`, `expo-splash-screen`, `expo-symbols`, `expo-glass-effect`, `@react-navigation/*`) → `web`. The last four have native folders and no `.web` files but run on web through their JS (checked with the SDK 58 default template).
3. Package has `*.web.js`/`*.web.ts` files, or `expo-module.config.json` lists `web` in `platforms` → `web`.
4. Package has `android/` or `ios/` native folders or an `expo-module.config.json` without `web` → `blocking`, unless config has `shims: { "<pkg>": { "mode": "noop" } }`, then `shimmed` with the generic no-op shim.
5. Anything else (pure JS) → `web`.

### build

1. **Config override.** In `workDir`:
   - Only `app.json`: set `expo.experiments.baseUrl = "/app"` and `expo.web.output = "single"`.
   - `app.config.js` or `app.config.ts` (also `.cjs`, `.mjs`, `.cts`, `.mts`): rename it to `app.config.user.<ext>`, then write a wrapper with the same extension that loads it (with the project's `@expo/require-utils`, as Expo does, falling back to `require`), calls it with the context if it's a function, and sets the two fields above on the result (inside `expo` when the result has one). The wrapper uses ESM syntax for `.mjs`/`.mts` and in `"type": "module"` packages.
   - Neither: write an `app.json` with the two fields.
2. **Metro override.** Rename an existing `metro.config.*` (`.js`, `.cjs`, `.mjs`, `.ts`, `.cts`, `.mts`) to `metro.config.user.*` (or start from `getDefaultConfig(projectRoot)` from the project's `expo/metro-config`). Write a new `metro.config.js` (`metro.config.cjs` in a `"type": "module"` package, since it's CommonJS) exporting an async function, so a user config that is itself a function receives Metro's defaults. It:
   - sets `resolver.resolveRequest` so that when `platform === 'web'` and the module name (or its package name: the prefix before `/`, or before the second `/` for scoped packages) is in the shim map, it resolves to the absolute path of the prebuilt shim file inside the CLI's `assets/rn-shims/<shim>.js`. Requests made from inside the shims folder resolve as if from the project root, so shims share the app's single React (R2). All other requests go to the previous resolver or `context.resolveRequest`.
   - adds the shims folder to `watchFolders`.
   - in a monorepo, also adds every `node_modules` folder from the app up to the workspace root and the other workspace members to `watchFolders`, and those `node_modules` folders to `resolver.nodeModulesPaths` (Expo does this for the real app, but the temp workspace isn't a workspace member).
   - keeps everything else from the user's config.
3. **Shim map.** Generated JSON written to `.tapframe/shim-map.json`: `{ "expo-haptics": "/abs/path/haptics.js", ... }`, built from `scan()` results plus config. A shim id with no prebuilt file stops the build (exit 3), naming the package and the `mode: "noop"` fix.
4. **Environment.** `EXPO_PUBLIC_TAPFRAME=1`, `CI=1`, `NODE_ENV=production`.
5. **Export.** `npx expo export --platform web --output-dir .tapframe/out --clear` in `workDir` with execa, streaming output when `--verbose`.
6. **Verify.** `.tapframe/out/index.html` exists, and its script and link URLs start with `/app/` (absolute `http(s)://` and `data:` URLs aren't the build's files and are skipped). Otherwise exit 5 with a hint about `baseUrl`.
7. **Status bar.** From the resolved config: `androidStatusBar.barStyle` and `androidStatusBar.backgroundColor` when set; otherwise `userInterfaceStyle: "dark"` gives `light-content` on `#000000`; else the defaults (`#ffffff`, `dark-content`). `statusBar` in `tapframe.config.json` overrides this.
8. Return `{ webDir: '.tapframe/out', statusBar }`.

### Prebuilt shims

`packages/shims-react-native` builds each shim into one self-contained ESM file (tsup, `bridge-client` inlined, `react` and `react-native` as externals) copied into the CLI at `assets/rn-shims/`. This avoids any dependency on the user's `node_modules` for our code.

Exception: `noop.js` is CommonJS. Metro compiles an ES module to CommonJS with a fixed set of named exports, and an app's `import { X } from 'pkg'` reads `X` off that exports object, so an ESM Proxy module only answers `default` (checked M1.9: every named import came back `undefined`). Assigning the Proxy to `module.exports` lets it answer any name. Metro wraps every module in a CommonJS function and ignores `package.json` `"type"`, so the file stays `noop.js`.

### Monorepos

`monorepo.ts` finds the workspace that lists the app, searching upwards from the project folder: `pnpm-workspace.yaml` `packages`, or `package.json` `workspaces` (array or `{ packages }`, for npm, yarn and bun). The package manager comes from the lockfile at the root. Member globs support `*`, `?`, `**` and `!` negations, matched without new dependencies; `node_modules` and dot folders are skipped. An app that no workspace lists is a standalone project.

- **scan** looks packages up from the app up to the workspace root (see scan).
- **build** adds the workspace's `node_modules` folders and members to the Metro config (see build step 2).
- **checkToolchain:** `@expo/metro-runtime` is an indirect dependency of `expo`; with pnpm's isolated layout it may resolve only from the installed `expo` package, which is where Metro finds it, so that counts as installed.

### Known risks (verify in Spike 1)

- Metro and symlinked `node_modules` in the temp workspace.
- Projects using `expo-router` with `web.output: "static"`: we force `single`; confirm routes still work through the service worker's index fallback.
- Monorepo projects (hoisted `node_modules`): supported since M3.3 (see Monorepos); covered by an npm workspace fixture only. pnpm and yarn are covered by unit tests, not E2E.

## Flutter adapter

`packages/adapter-flutter` is TypeScript that drives the developer's Flutter SDK. It builds a release web app for `/app/` with shimmed plugins swapped in through `dependency_overrides`.

### detect

`pubspec.yaml` exists and has `flutter: { sdk: flutter }` under `dependencies`.

### checkToolchain

- `flutter --version --machine` returns JSON; require Flutter 3.22 or newer (confirmed in Spike 2: 3.22.3 and 3.50.1 tested; DECISIONS M2.1-a).
- If missing, exit 4: `Flutter SDK not found. Install it from flutter.dev and make sure 'flutter' is on your PATH.`

### readAppInfo

`name` and `version` from `pubspec.yaml`. Id from `applicationId` in `android/app/build.gradle(.kts)` if present, else `name`.

### scan

Run `flutter pub get` in a temp copy if `.dart_tool/package_config.json` is missing. Then for every direct dependency:

1. In the shim registry (`src/registry.ts`: package → shim id, supported major versions and each shim's minimum Flutter and Dart) and the locked major version in `pubspec.lock` is supported → `shimmed`, note: `shim needs Flutter 3.41.0 (Dart 3.11.0) or newer` (the registry's value, checked against the shim's pubspec by adapter-flutter's tests; DECISIONS M2.4-h).
2. Shim exists but not for that major version → `blocking`, note: `tapframe supports image_picker 1.x; you have 0.8.x`.
3. Package's own `pubspec.yaml` (path from `package_config.json` `rootUri`) declares `flutter.plugin.platforms.web` → `web`.
4. Package is a plugin (`flutter.plugin` present) without `web` → `blocking`.
5. Pure Dart package → `web`.

A registry plugin the app overrides itself (`dependency_overrides` in `pubspec.yaml` or `pubspec_overrides.yaml`) skips rules 1–2: its override is checked with rules 3–5 and the note says `Your dependency_overrides entry is used, so tapframe doesn't shim it.` (build step 2; DECISIONS M2.3-b).

### build

**Step 1: Shim sources.** For each shimmed plugin, copy `assets/dart-shims/<plugin>/v<major>/` from the CLI into `workDir/.tapframe/shims/<plugin>/` (`<major>` follows pub caret semantics: `v1` for 1.1.2, `v0.8` for 0.8.9). Each shim folder is a Dart package whose `name:` equals the plugin's name and whose public API matches that major version. A shimmed plugin with no shim folder stops the build (exit 3) naming the plugin and its major (DECISIONS M2.3-f). Before anything is copied, each shim's pubspec `environment` (`flutter` and `sdk` floors) is compared with `flutter --version --machine`; a shim that needs a newer Flutter or Dart stops the build with exit 4, naming each plugin and the Flutter (and Dart) it needs, the Flutter being the registry's (the first release that meets both floors). See Flutter shims below (DECISIONS M2.4-c).

**Step 2: Overrides.** Add to the copy's `pubspec.yaml`:

```yaml
dependency_overrides:
  image_picker:
    path: .tapframe/shims/image_picker
  shared_preferences:
    path: .tapframe/shims/shared_preferences
```

Merge with any existing `dependency_overrides`. An existing override of the same package wins, and that plugin is reported as not shimmed (scan, above). When the project has a `pubspec_overrides.yaml` with its own `dependency_overrides` section, pub uses that one instead, so the overrides are merged there (DECISIONS M2.3-c).

Because the workspace lives in `<project>/.tapframe/build-<id>/`, relative `path:` dependencies (in `dependencies`, `dev_dependencies` and `dependency_overrides`, in both files) that point outside the project are rewritten to absolute paths to the same folders; pub only reads them. Paths inside the project stay relative, to the copied package (DECISIONS M2.3-d). The files are edited with the YAML document API and the failsafe schema, so comments and untouched values stay as written.

**Step 3: Fallback font (Flutter < 3.47 only).** Before 3.47, a `--no-web-resources-cdn` build still fetches its Roboto fallback from `fonts.gstatic.com`; the runtime CSP blocks it and no text renders (Spike 2). When the detected Flutter version is below 3.47 and the app's `pubspec.yaml` declares no `Roboto` family under `flutter.fonts`, copy the CLI's `Roboto-Regular.ttf` to `workDir/tapframe_fonts/Roboto-Regular.ttf` and add to the copy's `pubspec.yaml`:

```yaml
flutter:
  fonts:
    - family: Roboto
      fonts:
        - asset: tapframe_fonts/Roboto-Regular.ttf
```

Merge into any existing `flutter.fonts` list (created when the app has no `flutter:` section or an empty one). After the build, the font's `LICENSE.txt` and `NOTICE.md` are copied next to it, to `build/web/assets/tapframe_fonts/`, because the font is redistributed to visitors (Apache-2.0 § 4; DECISIONS M2.3-e). Flutter 3.47 and later bundle Roboto themselves in no-CDN builds, so nothing is added there. The font is Roboto 2.137, Apache-2.0, "Copyright 2011 Google Inc.", taken unmodified from the Flutter SDK; its source copy, `LICENSE.txt` and `NOTICE.md` live in `packages/adapter-flutter/assets/fonts/` and ship with the CLI together (DECISIONS M2.1-c). It covers the tested Latin text only: other scripts and emoji fall back to Noto fonts Flutter fetches from Google, which the runtime blocks (known limitation).

The platform override entrypoint that used to be step 3 (`debugDefaultTargetPlatformOverride` in a generated `lib/tapframe_main.dart`) is **dropped**: it stops release web builds from starting on 3.22.3 and 3.50.1 (Spike 2). The app's own entrypoint is built; the phone look comes from the player's chrome only (DECISIONS M2.1-b).

**Step 4: Get packages.** `flutter pub get` in `workDir`.

**Step 5: Build.** `flutter build web --release --base-href /app/ --dart-define=TAPFRAME=true --no-web-resources-cdn`. Add `--wasm` only when config `flutter.wasm` is true. Never pass `--web-renderer` (a forced `canvaskit` on 3.22 downloads CanvasKit from Google despite `--no-web-resources-cdn`). Add `--no-wasm-dry-run` when the detected version has it (DECISIONS M2.1-e). The build has a 20-minute timeout; its output goes to `--verbose`, and a failure exits 5 with its last 40 lines.

Flags are checked against the detected version before any slow step: the list comes from `flutter build web -h` (`--[no-]x` gives both forms). There are two kinds (DECISIONS M2.3-a):

| Kind | Flags | When the version lacks it |
| --- | --- | --- |
| Essential: without it the demo would be wrong or wouldn't start | `--release`; `--base-href /app/` (the demo is served from `/app/`); `--dart-define=TAPFRAME=true` (the app and shims detect demo mode); `--no-web-resources-cdn` (otherwise the renderer is fetched from Google and blocked, so the app never starts); `--wasm` when `flutter.wasm` is true | The build **stops** with exit 4, naming each flag and why it's needed; the fix is a Flutter version that has it (or `flutter.wasm: false` for `--wasm`) |
| Optional: nothing the demo needs depends on it | `--no-wasm-dry-run` (only hides a build message) | Left out. It is added only when the version has it (DECISIONS M2.1-e), so no warning; a future optional flag may be dropped with a warning |

When `-h` fails or lists no flags, the essential flags are passed as they are (`flutter build web` then rejects any it doesn't know, exit 5) and optional ones are left out. Once `build/web/index.html` exists the build continues; without it, exit 5.

**Step 6: Remove Flutter's service worker.** Delete `flutter_service_worker.js` from `build/web` and remove the `serviceWorkerSettings` entry from the `_flutter.loader.load({...})` call in `flutter_bootstrap.js`, if present. The same is done for a loader inlined in a custom `index.html`. Flutter's own `flutter.js` code (its `load({serviceWorkerSettings…})` parameter list) is left alone. Warn when no `_flutter.loader.load(` call is found, the pre-3.22 `loadEntrypoint` call is used, or `serviceWorkerSettings` remain (for example passed as a variable). Our runtime service worker serves everything (DECISIONS M2.1-d).

**Step 7: Status bar.** The adapter returns `#ffffff` / `dark-content`; the CLI applies `statusBar` from `tapframe.config.json` over it.

**Step 8: Return** `{ webDir: 'build/web', statusBar }`.

### How Dart shims reach the player

Shims call the client script through `dart:js_interop`:

```dart
@JS('__tapframe.send')
external JSPromise<JSAny?> _send(JSString type, JSAny? payload);
```

`window.__tapframe.send(type, payload)` is defined by the client script and returns a Promise that resolves with the player's reply.

### tapframe\_flutter (optional in-app package)

```dart
class Tapframe {
  static const bool isDemo = bool.fromEnvironment('TAPFRAME');
}
```

### Known risks (verified in Spike 2)

- Mouse drag doesn't scroll Flutter lists by default; the client script must convert mouse pointer events to touch-type pointer events. Confirmed, and the conversion works (3 browsers, both versions).
- CanvasKit download size; check first-load time against the 3 s goal. Measured: see the Spike 2 result and First-load measurement; 3.50.1 misses the goal on first frame (open performance gap).
- Flag differences across Flutter versions (`--no-web-resources-cdn`, service worker behavior). Confirmed; see build steps 3, 5 and 6.

### Known limitations (Spike 2)

- Non-Latin scripts and emoji: Flutter fetches Noto fallback fonts from Google, which the runtime blocks, so such text may not render. Only Latin text was tested.
- Package size: a 3.50.1 build is 14.5 MB packed (42 MB unpacked), over the 10 MB warning. Trimming debug symbols and unused renderer files is a later optimisation task (DECISIONS M2.1-h); nothing is removed without proving the app still works.
- First load: 3.50.1 takes about 4 s to Flutter's first frame in Spike 2 (goal 3 s); the M2.3 real build measured 2.7 s in one set of runs. Recorded as a performance gap, not hidden by changing the goal, until measured again with `fixtures/flutter-basic` (M2.6; DECISIONS M2.1-g).
- Build time: about 4 minutes for the small Spike 2 app (M2.3: 229 s on 3.22.3, 258 s on 3.50.1), from scan's temp-copy `flutter pub get` (run once by the CLI's scan and again by the adapter's), the workspace `pub get` and the release build. A later optimisation task.
- Real projects: M2.3 was verified on the Spike 2 app only. `pubspec_overrides.yaml` handling is unit-tested only; pub workspaces (`resolution: workspace`) aren't supported; path dependencies inside excluded top-level folders (`build`, `android`, `ios`, …) aren't copied into the workspace. Compatibility with real apps is checked with D7's sample app (M3.7).
- Flutter shims (M2.4): each plugin has one shim, for its current major. On Flutter 3.22 only 5 of the 13 can be used (shared_preferences, path_provider, in_app_purchase, sensors_plus, vibration); an app using one of the other 8 stops at build step 1 with exit 4. Older majors, or older-Flutter variants of a major, would be separate shims and aren't planned for M2.4. `doctor` shows each shim's minimum but doesn't check the installed SDK.
- Flutter versions that still have `--web-renderer` (3.22.3 tested) use the HTML renderer on Android phone user agents unless told otherwise; see DECISIONS M2.1-e.

## Shims

A shim is a drop-in replacement for a native module with the same exported names and types. It never throws, it logs each call once as `[tapframe] <module>.<fn>`, and it reads its options from `window.__tapframe.manifest.shims[<module>]`.

### Shim ids and behavior

| Shim id | Behavior | Bridge message |
| --- | --- | --- |
| `camera` | Pick or capture returns a sample photo from `seed/files/` (served at `/__seed/files/<path>`), or the default sample photo shipped with the runtime at `/__tapframe/samples/photo.jpg`; option `webcam: true` uses `getUserMedia` inside the app frame after visitor consent: a live `CameraView` preview and one captured frame per capture; picking from the library always returns the sample photo (a simulation); if the webcam is unavailable or refused, the sample photo is used. `webcam` is Expo only in v1: Flutter's `image_picker` shim always returns the sample photo (DECISIONS M2.4-e) | `camera.capture` (player shows shutter flash) |
| `haptics` | No-op locally; tells the player | `haptics.impact`, `haptics.notify` |
| `notifications` | Permissions granted; scheduled notifications fire after their delay with `setTimeout`; fake push token `ExponentPushToken[tapframe]` | `notification.show` |
| `location` | Permissions granted; returns `options.coords` (default 51.5072, -0.1276); `watchPosition` emits once | `location.icon` |
| `storage` | In-memory key/value seeded from the `storage` map in `seed/storage.json`; cleared on reset | none |
| `secure-storage` | Same as `storage`, separate namespace, seeded from the `secureStorage` map | none |
| `filesystem` | In-memory file tree seeded from `seed/files/`; document dir `/demo/documents/`, cache dir `/demo/cache/`. Seed files are fetched on first read; the boot data has no file list, so `readDirectoryAsync` lists a seed file only after it has been read | none |
| `purchases` | Products from `options.products` (`[{ id, title, price }]`; Flutter and react-native-purchases also read `description` and `currencyCode`, react-native-purchases also `packageType` and `entitlement`, see DECISIONS M3.5-c); purchase shows the sheet and resolves per reply (react-native-purchases rejects a cancel with the SDK's cancel error, `userCancelled: true`: DECISIONS M3.5-b); restore returns past demo purchases in this session; react-native-iap and react-native-purchases share products and purchases (M3.5-a) | `purchase.sheet` |
| `auth` | Sign-in returns `options.user` (default `{ id: 'demo', name: 'Demo User', email: 'demo@example.com' }`) | none |
| `share` | Opens the player's share sheet | `share.open` |
| `media-library` | Save downloads the file in the browser and shows a toast | `toast.show` |
| `biometrics` | Shows prompt, resolves per reply | `biometric.prompt` |
| `sensors` | Emits fixed readings at 10 Hz (at most; Expo `setUpdateInterval` can slow it) from `options.values` (format: Flutter shims › Options; expo-sensors reports the accelerometer in g, see DECISIONS M3.5-d) | none |
| `noop` | Generic: a `Proxy` module where every export is a function. Names ending in `Async` return a resolved Promise (of `undefined`); all others return `undefined`, so used as a component they render nothing. Built as CommonJS (`module.exports = Proxy`), the one exception to ESM shims: see Prebuilt shims | none |

### React Native module map (`adapter-expo/src/registry.ts`)

| Package | Shim id | API to cover in v1 |
| --- | --- | --- |
| `expo-camera` | `camera` | `CameraView` (renders sample image filling its box), `useCameraPermissions`, `CameraView.takePictureAsync` via ref |
| `expo-image-picker` | `camera` | `launchCameraAsync`, `launchImageLibraryAsync`, permission hooks and request functions |
| `expo-haptics` | `haptics` | `impactAsync`, `notificationAsync`, `selectionAsync`, enums |
| `expo-notifications` | `notifications` | `scheduleNotificationAsync`, `getPermissionsAsync`, `requestPermissionsAsync`, `getExpoPushTokenAsync`, `setNotificationHandler`, `addNotificationReceivedListener` |
| `expo-location` | `location` | `requestForegroundPermissionsAsync`, `getCurrentPositionAsync`, `watchPositionAsync`, `getLastKnownPositionAsync` |
| `@react-native-async-storage/async-storage` | `storage` | Full default export API |
| `expo-secure-store` | `secure-storage` | `getItemAsync`, `setItemAsync`, `deleteItemAsync` |
| `expo-file-system` | `filesystem` | `documentDirectory`, `cacheDirectory`, `readAsStringAsync`, `writeAsStringAsync`, `getInfoAsync`, `deleteAsync`, `makeDirectoryAsync`, `readDirectoryAsync` |
| `react-native-iap` | `purchases` | `initConnection`, `getProducts`, `requestPurchase`, `finishTransaction`, purchase listeners |
| `react-native-purchases` | `purchases` | `configure`, `getOfferings`, `purchasePackage`, `getCustomerInfo`, `restorePurchases` |
| `@react-native-google-signin/google-signin` | `auth` | `GoogleSignin.configure`, `signIn`, `signOut`, `getCurrentUser` |
| `expo-apple-authentication` | `auth` | `signInAsync`, `isAvailableAsync`, `AppleAuthenticationButton` (renders a styled button) |
| `expo-sharing` | `share` | `isAvailableAsync`, `shareAsync` |
| `expo-media-library` | `media-library` | `requestPermissionsAsync`, `saveToLibraryAsync`, `createAssetAsync` |
| `expo-local-authentication` | `biometrics` | `hasHardwareAsync`, `isEnrolledAsync`, `authenticateAsync` |
| `expo-sensors` | `sensors` | `Accelerometer`, `Gyroscope`, `Magnetometer` listeners and `setUpdateInterval` |

### Flutter plugin map (`adapter-flutter/src/registry.ts`)

Majors are the pub.dev majors current on 2026-11-28 (DECISIONS M2.4-a); an app on another major gets scan rule 2's note. "Needs" is the shim's minimum Flutter (Dart): its vendored release's `environment`, lowered to Flutter 3.22 / Dart 3.4 only where the shim resolves, analyzes clean and passes its tests on Flutter 3.22.3 (DECISIONS M2.4-c). `doctor` shows it; `tapframe build` enforces it (exit 4).

| Plugin | Shim id | Major | Vendored release | Needs | API covered in v1 |
| --- | --- | --- | --- | --- | --- |
| `image_picker` | `camera` | 1.x | 1.2.4 | 3.41 (3.11) | `ImagePicker().pickImage`, `pickMultiImage`, `pickMedia`, `pickMultipleMedia` returning `XFile`; `pickVideo` returns null; `retrieveLostData` empty |
| `shared_preferences` | `storage` | 2.x | 2.5.6 | 3.22 (3.4) | `SharedPreferences` (legacy), `SharedPreferencesAsync`, `SharedPreferencesWithCache`: all getters and setters |
| `flutter_secure_storage` | `secure-storage` | 11.x | 11.2.0 | 3.32 (3.8) | `read`, `write`, `delete`, `readAll`, `deleteAll`, `containsKey` |
| `path_provider` | `filesystem` | 2.x | 2.1.6 | 3.22 (3.4) | `getApplicationDocumentsDirectory`, `getTemporaryDirectory`, `getApplicationSupportDirectory`, `getLibraryDirectory`, `getApplicationCacheDirectory` (demo paths) |
| `flutter_local_notifications` | `notifications` | 23.x | 23.0.4 (+ `flutter_local_notifications_web` 2.0.0 types) | 3.44 (3.12) | `initialize`, `show`, `zonedSchedule`, `periodicallyShow`, `pendingNotificationRequests`, `cancel`, `cancelAll`, permission requests |
| `geolocator` | `location` | 14.x | 14.1.2 (+ `geolocator_web` 4.1.4 `WebSettings`) | 3.24 (3.5) | `checkPermission`, `requestPermission`, `isLocationServiceEnabled`, `getCurrentPosition`, `getLastKnownPosition`, `getPositionStream`, `distanceBetween`, `bearingBetween` |
| `in_app_purchase` | `purchases` | 3.x | 3.3.1 | 3.22 (3.4) | `isAvailable`, `queryProductDetails`, `buyNonConsumable`, `buyConsumable`, `completePurchase`, `restorePurchases`, `purchaseStream` |
| `google_sign_in` | `auth` | 7.x | 7.2.0 | 3.29 (3.7) | `GoogleSignIn.instance.initialize`, `authenticate`, `attemptLightweightAuthentication`, `authenticationEvents`, `authorizationClient`, `signOut`, `disconnect` |
| `sign_in_with_apple` | `auth` | 8.x | 8.2.0 | 3.44 (3.12) | `getAppleIDCredential`, `isAvailable`, `getCredentialState`, `getKeychainCredential`, `SignInWithAppleButton` |
| `share_plus` | `share` | 13.x | 13.3.1 | 3.38.1 (3.10) | `SharePlus.instance.share(ShareParams)`; the deprecated `Share.share`, `Share.shareUri`, `Share.shareXFiles` |
| `local_auth` | `biometrics` | 3.x | 3.0.2 | 3.38 (3.10) | `canCheckBiometrics`, `isDeviceSupported`, `getAvailableBiometrics`, `authenticate` |
| `sensors_plus` | `sensors` | 7.x | 7.1.1 | 3.19 (3.3) | `accelerometerEventStream`, `userAccelerometerEventStream`, `gyroscopeEventStream`, `magnetometerEventStream`, `barometerEventStream` |
| `vibration` | `haptics` | 3.x | 3.2.1 | 3.22 (3.4) | `Vibration.vibrate` (duration, pattern, amplitude, preset), `hasVibrator`, `hasAmplitudeControl`, `hasCustomVibrationsSupport`, `cancel` |

Tapframe itself needs Flutter 3.22 or newer (toolchain check), so a shim's lower minimum (sensors_plus) changes nothing.

### Flutter shims (`dart/tapframe_shims/<plugin>/v<major>/`)

**Design (DECISIONS M2.4-b).** Each shim is a Dart package named after the plugin: the plugin's public Dart files copied unchanged from the exact pub.dev release (`dart/tool/vendor.json` lists version, archive SHA-256, files and each edit with its reason; `pnpm dart:vendor` refuses a hash mismatch or an edit that doesn't match exactly once), plus one Tapframe implementation of the plugin's platform interface in `lib/src/tapframe/`, declared as the package's only (web) plugin with `registerWith([Object? registrar])`. No shim depends on a `*_web` / `*_for_web` package (it would register after the shim and replace it). Each shim carries an identical copy of the Dart bridge (`dart/tapframe_shims/_bridge/`, synced by `pnpm dart:sync`), which follows `packages/bridge-client`'s rules: never throws, 60 s timeout values, options merged by shim id, seeds from the boot data, each call logged once as `[tapframe] <module>.<fn>`.

**Options (DECISIONS M2.4-d).** Read from `manifest.shims[<shim id>]` like the Expo shims; where the formats differ from the Shims table:

| Shim id | Flutter option format |
| --- | --- |
| `storage` (shared_preferences) | Seeds from `seed/storage.json` › `storage`. A value that parses as a JSON number, boolean or list of strings becomes that type; anything else stays text. Legacy `SharedPreferences` sees them under its default `flutter.` prefix |
| `sensors` | `options.values`: `{ accelerometer: {x,y,z}, userAccelerometer: {x,y,z}, gyroscope: {x,y,z}, magnetometer: {x,y,z}, barometer: { pressure } }`; defaults accelerometer 0 / 9.81 / 0, userAccelerometer and gyroscope 0 / 0 / 0, magnetometer 0 / 22 / -42 µT, barometer 1013.25 hPa; a missing axis keeps its default; 10 Hz |
| `purchases` | `options.products`: `[{ id, title, price, description?, currencyCode? }]`; `currencyCode` defaults to `USD`; `rawPrice` is parsed from `price` |
| `location` | `options.coords` `{ latitude, longitude }`; the status bar icon shows for 2 s per read and stays on while a position stream has a listener |
| `auth` | `options.user` `{ id, name, email, photoUrl? }` for both google_sign_in and sign_in_with_apple |
| `camera` | `options.photo` (a path in `seed/files/`) or the runtime's sample photo; `webcam` is ignored |

**Limitations per plugin.** All are demo behaviour, not errors:

| Plugin | Limitations |
| --- | --- |
| image_picker | Sample photo only; max size and quality ignored; multi-pick returns one photo; video picks return null |
| shared_preferences | `getDouble` on a whole-number seed (`"2"`) fails because it's an int; an app that calls `setPrefix` doesn't see the legacy seeds |
| flutter_secure_storage | Platform options ignored; `isCupertinoProtectedDataAvailable` returns null |
| path_provider | Paths only: `dart:io` file operations on them still throw on the web; external storage and downloads return null |
| flutter_local_notifications | Banner shows title and body only (icons, images, actions ignored); `matchDateTimeComponents` repeats fire once; periodic ones only while the demo runs; tapping the banner doesn't call `onDidReceiveNotificationResponse`; schedules more than 24.8 days ahead never fire; Android/iOS-specific implementations resolve to null, as on the web |
| geolocator | One fixed position; streams emit once; location settings ignored |
| in_app_purchase | Products from options only; restore re-sends this session's non-consumables; no Android/StoreKit platform addition; store country US |
| google_sign_in | No account picker: `authenticate` signs in the demo user at once; lightweight sign-in finds the user only after that; a `photoUrl` option makes the avatar widget load that image (the runtime CSP decides whether it can) |
| sign_in_with_apple | No dialog; `getKeychainCredential` returns a demo credential instead of throwing |
| share_plus | Files aren't passed to the sheet (text, title and link only) |
| local_auth | A cancelled prompt returns false instead of throwing `LocalAuthException`; options ignored |
| sensors_plus | Fixed readings at 10 Hz whatever `samplingPeriod` asks |
| vibration | Patterns and presets are one impact (strength from the highest amplitude); `cancel` does nothing |

**Licences (DECISIONS M2.4-i).** The copied files keep their upstream licences (BSD-3-Clause, MIT, BSD-2-Clause; image_picker's LICENSE also carries an Apache-2.0 notice) and copyright headers unchanged. Each shim folder has `LICENSE` with only the upstream licence texts (several sources: each under its package name, separated by a line of 80 hyphens, the format `flutter build` reads, so all of them appear in the demo's `assets/NOTICES`), the upstream `AUTHORS` file where the release has one, and a generated `NOTICE.md` (sources, hashes, copied files, edits, and which files are Tapframe's). Tapframe's own files (`pubspec.yaml`, `lib/src/tapframe/`, `test/`) aren't covered by those licences, and Tapframe's licence doesn't apply to the copied files. The CLI ships all three files with each shim.

**Checks.** `pnpm test` runs the consistency checks without Flutter (registry ↔ folders ↔ `vendor.json`, minimums, one web plugin, bridge copies, licence files, no `*_web` dependency). `pnpm dart:check <flutter-sdk>` runs pub get, analyze and the Dart tests for one SDK, skipping shims whose minimum is higher; it needs a Flutter SDK, so it isn't in `pnpm test` or CI yet.

### Handled by the client script, not shims

- `navigator.vibrate` is replaced with a function that sends `haptics.impact`. This covers React Native's `Vibration` (through react-native-web) and Flutter's `HapticFeedback` on web.
- Network replay is handled by the runtime service worker, so no `fetch` shim is needed.

### Writing a new shim (checklist)

1. Add the shim id to the table above if it's new.
2. Implement for each framework with the exact public API of the target version.
3. Add the module to the adapter registry.
4. Use it in `fixtures/expo-basic` or `fixtures/flutter-basic` with a visible button.
5. Add an E2E test that taps the button and asserts the bridge message or UI result.

## Runtime origin

`packages/runtime` is a static site: served locally in Phase 1 and deployed to `run.tapframe.dev` later. It is the only place apps execute: a sandboxed iframe on our own origin, so an app can never touch the host page. It has four files: `runtime.html`, `runtime.js`, `sw.js` and `client.js`, plus static assets: look fonts under `/__tapframe/fonts/` (Roboto, Inter) and the default sample photo at `/__tapframe/samples/photo.jpg`. The service worker also generates `/__tapframe/session.js` on the fly.

### Why a separate origin

The iframe needs `allow-same-origin` so the service worker and Cache Storage work. That flag is safe only because the iframe's origin is ours, never the host site's. Never serve the runtime from the same origin as a host page; the player refuses if `runtime-origin` equals `location.origin`.

### Hosting

- **Phase 1:** served locally. `tapframe preview` serves it at `http://localhost:4281` while the playground is on `:4280`; `tapframe serve-runtime` serves it alone for testing on your own local site. The player's `runtime-origin` attribute points at it, e.g. `runtime-origin="http://localhost:4281"`. The CLI ships the runtime files and the playground page in its own `assets/`. The local servers listen on the loopback addresses only (127.0.0.1 and ::1; no option to expose them on the network in Phase 1), answer only GET and HEAD, serve only files inside their folder (plus the one demo file), and send `X-Content-Type-Options: nosniff`. Every file is `Cache-Control: no-cache` with an ETag, because Phase 1 runtime URLs carry no version; longer caching waits for versioned URLs in hosted deployment. Usage problems (a taken port, a missing or invalid `--file`) exit 2 with a fix; missing CLI files exit 10.
- **Hosted (not built yet):** Cloudflare Pages project `tapframe-runtime` at `https://run.tapframe.dev`, which becomes the player's default `runtime-origin`.
- `_headers` (hosted) and the local servers (Phase 1) set the same headers: `runtime.html` gets `Content-Security-Policy: frame-ancestors *` and no `X-Frame-Options` (the page itself also carries a meta CSP: `default-src 'none'; script-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'`, where `frame-src 'self'` is for the new-tab shell's runtime frame); `sw.js` gets `Cache-Control: no-cache`; everything else is cached by version.

### Session flow

1. The player creates `<iframe src="<runtime-origin>/runtime.html?v=<runtimeVersion>" sandbox="allow-scripts allow-same-origin allow-popups allow-forms">`. Add `allow="camera"` only when the manifest enables the webcam option (a `shims` entry with `shim: 'camera'` and `options.webcam === true`). The player knows this before the iframe exists: it reads `manifest.json` from the downloaded file itself (zip central directory, stored or deflated via `DecompressionStream('deflate-raw')`, at most 256 KB). An unreadable manifest means no camera; the runtime still validates the whole file.
2. `runtime.js` registers `sw.js` with scope `/` and waits until the page is controlled (`navigator.serviceWorker.controller` set). If it isn't controlled once `navigator.serviceWorker.ready` resolves, it posts `{ type: 'claim' }` to `registration.active`; the worker calls `clients.claim()` and the page waits up to 1.5 s for `controllerchange`. Only if that fails does it reload once. Claiming every client is safe because the runtime origin only ever serves Tapframe sessions. (Spike 3: without the claim step, every repeat visit fails in Firefox.)
3. If registration fails, post `runtime.error` with code `sw-unavailable`. The player then offers "Open demo in a new tab", which opens `runtime.html` as a top-level window; after the `runtime.connect` handshake (Bridge messages › New-tab fallback) it sends the file over the `MessagePort`.
4. Post `runtime.ready` to the parent.
5. On `runtime.load`: unzip with fflate, validate `manifest.json` against the bundled schema, check every sha256 in `hashes.json` with `crypto.subtle.digest`. On failure post `runtime.error` (`integrity` or `unsupported-format`).
6. Send files to the service worker: `{ type: 'session.files', sessionId, manifest, files: { [path]: ArrayBuffer } }` (buffers transferred). The worker writes `app/**` into Cache Storage `tapframe-<sessionId>` under keys `<runtime-origin>/app/<path>`, writes `seed/files/**` into the same cache under `<runtime-origin>/__seed/files/<path>`, stores the parsed HAR and storage seed under `/__seed/<sessionId>/`, and records `{ sessionId, createdAt }` in cache `tapframe-meta` (last, so a half-written session is never served). The worker accepts `session.files` only from a `/runtime.html` client, never overwrites an existing session, and cleanup never deletes a session that is still being written. `/__seed/<sessionId>/` keys are never routed.
7. Post `runtime.loaded` with the manifest, then `location.replace('/app' + startPath + '?__s=' + sessionId)`.
8. Cleanup: on every runtime start, delete `tapframe-*` caches older than 2 hours, and the IndexedDB databases (`tapframe:<sessionId>:*`) of sessions that have no open page and aren't being written.

### Service worker (sw.js)

**Session mapping.** A navigation request carries `__s`. The worker maps `event.resultingClientId → sessionId` and persists the map in `tapframe-meta` (workers can be stopped at any time). Subresource requests use `event.clientId` to find the session. No session found → navigations get `runtime.html`, other requests 404.

**Session end.** client.js posts `{ type: 'session.ended' }` to the worker on `pagehide`. The worker takes the session from the sender's own client id (a page can only end its own session) and deletes that session's IndexedDB databases once their connections close.

**Routing table**

| Request | Response |
| --- | --- |
| `GET /runtime.html`, `/runtime.js`, `/__tapframe/client.js`, `/__tapframe/fonts/*`, `/__tapframe/samples/*` | Network, cached by version |
| `GET /__tapframe/session.js` | Generated JS: `window.__tapframe_boot = { sessionId, manifest, storage, device, platformLook, playerOrigin, timings };` (`device` and `platformLook` from `runtime.load`, informational; `playerOrigin` = the origin that sent `runtime.load`, or `*` when it was opaque; `timings` = `{ unzipHashMs, cacheWriteMs }` for the first-load breakdown). The session comes from `event.clientId`; when the worker serves app HTML it rewrites the injected tag to `/__tapframe/session.js?s=<sessionId>`, because WebKit reuses one response for the same URL across frames that load at the same time (even with `no-store`), which gave two demos on one page the same boot data. The parameter only makes the URL unique; it never selects the session |
| `GET /__seed/files/**` (same origin) | Cache match in `tapframe-<sessionId>`; miss → 404 |
| `GET /app/**` (same origin) | Cache match in `tapframe-<sessionId>`; miss on a navigation or `Accept: text/html` → `/app/index.html` (SPA fallback); other misses → 404 |
| Cross-origin `GET` with `destination` image, font or style | Network (remote images and fonts keep working) |
| Other cross-origin requests | HAR replay (below) |

**HTML response headers** set by the worker:

`Content-Security-Policy: default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline' https:; img-src * data: blob:; font-src * data:; connect-src 'self' <harOrigins> <liveHosts>; frame-src 'none'; worker-src 'self' blob:`. `<harOrigins>` is every origin found in the session's HAR; the worker builds the list. Only origins the policy can reach are listed: `replay-only` → HAR origins only, `live` → `liveHosts` only, `replay-then-live` → both. Browsers check CSP before a request reaches the worker, so a recorded origin must be allowed here or it can never be replayed. Add `'unsafe-eval'` only if Spike 1 or 2 shows a framework needs it.

**HAR replay** (keys come from `@tapframe/core/har-key`, which `tapframe record` uses too: M3.2-d)

- Key = method + URL with query params sorted and params in `seed.ignoreParams` removed (default: `_`, `t`, `timestamp`, `cacheBust`), plus sha256 of the body for POST, PUT and PATCH.
- Hit → `new Response(body, { status, headers })` from the recorded entry; repeated identical requests replay in order, then the last one repeats.
- Miss with policy `replay-only` → `503` with JSON `{ "error": "tapframe: response not recorded" }`, and a `network.miss` message to the requesting client via `Client.postMessage` (see Bridge messages, Worker → client).
- Miss with `replay-then-live` and the host in `liveHosts` → `fetch(request)`; host not listed → 503 as above.
- Policy `live` ignores the HAR completely: requests to hosts in `liveHosts` always go to the network (fresh responses); any other host → 503 as above.
- `liveHosts` entries are a host (`api.example.com`), a host and port (`localhost:8080`) or an origin (`https://api.example.com`). Wildcard entries never match.
- Live requests are sent with `credentials: 'omit'` and `referrerPolicy: 'no-referrer'`, so the visitor's own cookies for that API are never used by a demo.

### Client script (client.js)

Injected by the CLI as the first scripts in `app/index.html`, in this order: `<script src="/__tapframe/session.js"></script><script src="/__tapframe/client.js"></script>`. It's a classic script, under 15 KB gzipped, with no dependencies. It must finish before app code runs.

Responsibilities:

1. **Global API.** `window.__tapframe = { isDemo: true, manifest, send(type, payload): Promise<reply>, on(type, fn) }` (frozen, non-writable). `send` posts an envelope to `window.parent` (the player, or the tab shell in the new-tab fallback; never `window.opener`), with `targetOrigin` = `__tapframe_boot.playerOrigin`. Requests that have a reply (`share.open`, `purchase.sheet`, `biometric.prompt`, `camera.capture`) resolve on the matching reply or after 60 s with the timeout value; all other messages resolve at once. Incoming messages are accepted only from that window, at that origin, and only `system.*` requests or replies; `on(type, fn)` returns an unsubscribe function.
2. **Storage isolation (SEC-R1).** Replace `window.localStorage` and `window.sessionStorage` with in-memory `Storage` implementations (via `Object.defineProperty` on `window`), seeded from `__tapframe_boot.storage.localStorage` if present. Replace the `cookie` accessor on `Document.prototype` with an in-memory jar (expiry honoured, no path/domain scoping) and remove `window.cookieStore`, so the real cookie jar is never written. IndexedDB keeps working: `IDBFactory.prototype.open`/`deleteDatabase`/`databases` add or filter the prefix `tapframe:<sessionId>:` and `IDBDatabase#name` hides it. On `pagehide` (not persisted) and before `system.reset`, client.js closes its connections and deletes the session's databases, and posts `session.ended` to the worker, which also deletes them (a page being torn down can drop its own requests). **This is not a security boundary.** All demos share the runtime origin, so a demo that deliberately bypasses client.js (another frame via `parent.frames`, a worker, a popup) can read another open demo's data. It keeps demos from colliding and leaves no app data on the shared origin after a session; it doesn't protect against a malicious demo. Hosted deployment needs one origin per project (SECURITY.md SEC-R1).
3. **Vibration.** Replace `navigator.vibrate` with a function that sends `haptics.impact` (`medium`) and returns true.
4. **Routes.** Wrap `history.pushState`, `history.replaceState` and listen to `popstate`. Send `app.route` with the path minus the `/app` prefix and with `__s` removed from the query, only when it changed. Send `app.started` `{ path, appBootMs }` once, on the window `load` event.
5. **Excluded routes.** A path matches an `manifest.exclude` entry when `path === entry` or `path` starts with `entry + '/'` (no wildcards in Phase 1). On a match, call `history.back()` and send `toast.show` with "Not available in this demo". Every match goes back, but the toast shows once per path within 1 s: one Flutter navigation hits the same excluded path twice (its Navigator 1 history writes the new route with `replaceState`, then with `pushState` after the first back), DECISIONS M2.6-b.
6. **Player commands.** `system.back` → `history.back()`. `system.navigate` → `history.pushState` then dispatch `popstate` (`path` must pass the same check as `startPath`; anything else is ignored). `system.reset` → delete the session's databases (at most 1 s), then `location.replace('/runtime.html?reset=1')`.
7. **Touch emulation** (only when `matchMedia('(pointer: fine)')` matches):
   - Draw a finger dot: a 28 px circle (`rgba(0,0,0,0.22)`, 2 px white border) that follows the mouse, shrinks to 22 px while pressed, and hides when the mouse leaves. Set `cursor: none` on `html`.
   - React Native apps: drag-to-scroll. On mouse down, find the nearest ancestor that scrolls (overflow auto or scroll, and content larger than its box). After 6 px of movement, scroll it with the pointer, then apply momentum on release (velocity decays by 0.95 per frame). If the pointer moved more than 6 px, cancel the next `click` in the capture phase.
   - Flutter apps: in the capture phase, stop mouse pointer events and re-dispatch them on `event.composedPath()[0]` (not `event.target`, which is retargeted at shadow roots) as `PointerEvent`s with `pointerType: 'touch'`, `pointerId: 1`, `isPrimary: true` and the same coordinates. Only a primary-button press converts (down, its moves, up or cancel): hover moves and other buttons are stopped and not re-dispatched, as a finger neither hovers nor has other buttons. If the primary button was released where the frame couldn't see it, the next mouse move without it re-dispatches as `pointerup`; a new press while one is still active first sends `pointercancel` for the old one (DECISIONS M2.5-a). Touch and pen pointers pass through unchanged. Spike 2 confirmed Flutter scrolls with these in Chromium, Firefox and WebKit on 3.22.3 and 3.50.1 (DECISIONS M2.1-f).
8. **Phone feel.** CSS: `user-select: none` except in inputs and textareas, `-webkit-tap-highlight-color: transparent`, `overscroll-behavior: none` on `html` and `body`, and no scrollbars (`scrollbar-width: none` on every element plus `::-webkit-scrollbar { display: none }`), since phones draw none; scrolling itself is unchanged.
9. **Errors.** `window.onerror` and `unhandledrejection` send `analytics.event` with name `app.error` and a short message (at most 200 characters, at most 20 per page). A `network.miss` message from the service worker is forwarded as `analytics.event` `{ name: 'network.miss', props: { url } }`.
10. **Look fonts.** Inject `@font-face` rules that alias the family names `-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `Roboto`, `Helvetica Neue`, `Helvetica` and `Arial` to the look font (Roboto for the Android look, Inter for the iOS look), served from `/__tapframe/fonts/`. Never alias `system-ui` or `sans-serif` (Spike 1: browsers don't consistently let generic families be overridden).

## Player package

`packages/player` defines the `<tap-frame>` custom element: no framework, no runtime dependencies, under 40 KB gzipped. It draws the phone, loads the file, hosts the runtime iframe and acts out bridge messages.

### Builds

- ESM for `@tapframe/player` (importing it defines the element).
- IIFE `player.js`; later it's also served from the CDN at `https://cdn.tapframe.dev/player@1/player.js` (latest 1.x) and `player@1.2.3/player.js` (pinned).
- Define guard: `if (!customElements.get('tap-frame')) customElements.define('tap-frame', TapframeElement)`.
- Both builds bundle `@tapframe/devices` (presets and frame drawings), so the player has no runtime dependencies. Message payloads are checked by hand-written validators (a unit test proves they agree with `@tapframe/schema`), so zod isn't bundled.

### Attributes

| Attribute | Values | Default |
| --- | --- | --- |
| `src` | URL (relative to the page) or hosted id matching `^tf_[A-Za-z0-9]+$` (not built yet) | required |
| `device` | key from `devices.json`, or `none` for no frame. A device chosen on the page (this attribute, `setDevice()` or the device menu) also brings its preset's look, so one build plays as any phone | manifest device, then `pixel-8` |
| `color` | `black`, `silver`, `blue` | `black` |
| `autoplay` | `visible`, `click`, `off` | `click` |
| `controls` | comma list of `restart`, `back`, `rotate`, `device`, `fullscreen` | `restart,back` |
| `poster` | image URL | none until the manifest is loaded, then a generic phone screen |
| `scale` | `fit` or a number | `fit` |
| `theme` | `light`, `dark`, `auto` | `auto` |
| `nav` | `gesture`, `three-button` (Android look only) | `gesture` |
| `look` | `android`, `ios`: forces the platform look (status bar, sheets, look font) | the chosen device's look; else the manifest's `platformLook` |
| `start-path` | route to open | manifest `startPath` |
| `runtime-origin` | URL | `https://run.tapframe.dev` (set it to your local runtime in Phase 1) |
| `api-origin` | URL for hosted ids (not built yet) | `https://api.tapframe.dev` |

### JavaScript API

| Member | Behavior |
| --- | --- |
| `ready: Promise<void>` | Resolves after `runtime.loaded` |
| `start()` | Starts loading if idle |
| `restart()` | Sends `system.reset`. The next `runtime.ready` is the acknowledgement; the player then re-sends `runtime.load` with a **new** `sessionId` (fresh seed). No `runtime.ready` within 3 s → re-create the iframe (new-tab fallback: `runtime-timeout`) |
| `stop()` | Removes the iframe and returns to the poster (new-tab fallback: sends `runtime.close`, and the tab closes itself) |
| `navigate(path)` | Sends `system.navigate` |
| `setDevice(key)` | Changes the frame and iframe size without reloading the app |
| `state` | `idle`, `loading`, `running`, `ended`, `error` |

Events are `CustomEvent`s on the element: `ready`, `start`, `screen` (`detail.path`), `end` (`detail.reason`: `timeout`, `user`; `detail.seconds`), `error` (`detail.code`, `detail.message`).

### Lifecycle

1. **connectedCallback.** Attach an open shadow root and render: the stage, the frame SVG, the screen area (status bar, viewport, bottom bar), the poster with a play button, and the controls row. Nothing is fetched yet.
2. **Resolve src.** A hosted id calls `GET {api-origin}/v1/demos/{id}` (not built yet; in Phase 1 the player shows the error card with code `unsupported-src` for hosted ids), which returns `{ fileUrl, posterUrl, device, name }`. Otherwise resolve the URL against `document.baseURI`.
3. **Autoplay.** `visible` uses an `IntersectionObserver` at 30% visibility; `click` waits for the play button; `off` waits for `start()`.
4. **Load.** `fetch(src)` with a progress ring (read the body stream; total from `Content-Length` if present). Reject over 50 MB (`too-large`). Keep the `ArrayBuffer`.
5. **Iframe.** Create it now (never earlier), with `title="Tapframe demo"` and the sandbox attributes from the Runtime origin section. Never move the iframe in the DOM once created (moving reloads it); rotate, device changes and fullscreen resize it in place. Size it to the device's viewport: width = device width; height = device height minus status bar minus bottom bar.
6. **Handshake.** Wait for `runtime.ready` (10 s timeout → `runtime-timeout`). Post `runtime.load` with `buffer.slice(0)` transferred (keeping the original for restarts) and `startPath` from the `start-path` attribute when set. Wait for `runtime.loaded` (20 s timeout, `runtime-timeout`). Update name, device and status bar from the manifest. Dispatch `ready` and `start`. A `runtime.ready` that arrives while running (the runtime page loaded again, e.g. a full reload inside the app) is treated like a restart acknowledgement: a new session is loaded.
7. **Session timer.** At `session.maxMinutes`, show an overlay "Demo ended · Restart", remove the iframe and dispatch `end` with reason `timeout`. Test-only: a `__testSessionMs` property on the element overrides the length, honoured only when `runtime-origin` is on `localhost` or `127.0.0.1`. It is not part of the public API and is not documented. It may be set before the element is defined (it survives the upgrade).

### Acting out bridge messages

| Message | Player behavior |
| --- | --- |
| `haptics.*` | Shake the stage for 200 ms (translateX ±3 px, 4 cycles). With `prefers-reduced-motion`, show a small vibration icon in the status bar for 600 ms instead |
| `notification.show` | Banner slides down from the status bar (look-specific style), auto-hides after 4 s, tap to dismiss. `icon` is shown only when it is a `data:image/(png\|jpeg\|gif\|webp);base64,` URL of at most 200 KB, so the host page never fetches from a server the demo chose |
| `share.open` | Bottom sheet with "Copy link" and "Close"; reply `shared` or `dismissed` |
| `purchase.sheet` | Store-style sheet with title and price; "Buy" shows a spinner for 1 s, then a check; reply `purchased` or `cancelled` |
| `biometric.prompt` | Fingerprint dialog (Android look) or face prompt (iOS look); tap → reply `success: true` |
| `camera.capture` | White shutter flash for 150 ms over the viewport, then reply `{ ok: true }`. The shim supplies the sample photo itself |
| `toast.show` | Toast near the bottom for 2.5 s |
| `location.icon` | Show or hide a location icon in the status bar |
| `app.route` | Dispatch `screen` |
| `analytics.event` | Forward to hosted analytics when the demo is hosted (not built yet); otherwise ignore |

Sheets, banners and dialogs are drawn by the player inside the screen area, over the iframe, so they look like system UI. Every string in them comes from the demo and is set as text, never as HTML. One sheet or dialog at a time: a new one dismisses the open one, which replies with its cancel value (`dismissed`, `cancelled`, `success: false`); tapping outside a sheet cancels it.

### Status bar and bottom bar

- Status bar height from the preset; background and icon color from `manifest.statusBar`. Clock shows the visitor's local time `HH:MM`, updated every minute. Signal, wifi and battery icons are inline SVG.
- Android look: gesture pill (default, the preset's bottom bar), or with `nav="three-button"` a 48 px 3-button nav bar (back → `system.back`, home → `system.navigate` to the `start-path` attribute or the manifest `startPath`, recents does nothing and is `aria-disabled`); the iframe is shorter by the difference. Rotated, the buttons stack in the right-hand strip. iOS look: a home indicator pill (`nav` is ignored).

### Scaling

The stage is a fixed-size box (frame width × frame height in CSS px). A `ResizeObserver` on the host computes `scale = hostWidth / frameWidth` (or the `scale` attribute) and applies `transform: scale(s)` with `transform-origin: top left`; the host's height is set to `frameHeight × s`. Default host style: `display: block; width: 100%; max-width: 380px`.

### Phones and tablets (coarse pointer, width ≤ 600 px)

Show the poster card with an "Open demo" button. On tap, open a full-screen overlay (`position: fixed; inset: 0`) and create the iframe directly inside it (never move an existing iframe) at the viewport size, with no frame, no scaling and a close button; lock page scroll while open. The client script skips touch emulation automatically.

- **When the mode applies (DECISIONS M3.1-a):** the media query `(pointer: coarse) and (max-width: 600px)` is checked when the demo opens and the mode is kept until it is closed: a phone rotated past 600 px keeps the overlay (the iframe is resized in place, not reloaded); the frame or card is chosen again only while idle.
- **Opening (M3.1-b):** `autoplay="visible"` never opens the overlay on its own (it would take over the page while scrolling); the Open demo button or `start()` does.
- **The overlay** is a modal `<dialog>` opened with `showModal()` (top layer; the page behind is inert), named "<app name> demo" (`aria-label`). Focus starts on the close button ("Close demo", a real `<button>`, keyboard operable) and goes back to the Open demo button when it closes. The system UI (sheets, banners, toasts, loading, the shake) is drawn inside the overlay. The poster card keeps room for the app's name, so the Open demo button doesn't move when the name arrives.
- **Cards (M3.1-c):** "Demo ended" and error cards show inside the overlay; the close button stays available.
- **Closing (M3.1-d):** the close button and Esc close the overlay, remove the iframe and dispatch `end` with reason `user`, once per session (a session already ended by the timer or an error ends nothing more). The Android back button isn't captured.
- **Scroll lock (M3.1-e):** while open, `overflow: hidden` and `overflow-anchor: none` (both `!important`) go on `<html>` and `<body>`; the first stops the user scrolling the page, the second stops the browser's scroll anchoring moving it when something behind the overlay changes size. The lock is counted across players, and the last close restores the page's own inline values and priorities exactly. The scroll position isn't saved or restored: nothing but the page's own scripts can move it while locked.

### Controls

Real `<button>`s with `aria-label`s, keyboard focusable: restart, back, rotate (swap iframe width and height; the frame drawing turns −90°, the status bar is hidden and the bottom bar becomes a strip on the right, as on a phone in landscape), device (menu of presets plus "No frame"), fullscreen (`requestFullscreen()` on the host; in full screen `fit` also limits the scale by the height).

### Styling hooks

CSS custom properties `--tapframe-frame-color`, `--tapframe-accent`, `--tapframe-controls-bg`, `--tapframe-font`; parts `::part(frame)`, `::part(controls)`, `::part(poster)`.

### Error codes

| Code | When | Shown to visitor |
| --- | --- | --- |
| `fetch-failed` | File request fails | "Couldn't load this demo." + Retry |
| `too-large` | Over 50 MB | "This demo is too large to load." |
| `runtime-timeout` | No `runtime.ready` in 10 s | "Demo didn't start." + Retry |
| `sw-unavailable` | Browser blocks service workers in frames | "This browser can't run the demo here." + "Open demo in a new tab" button |
| `integrity` | Hash check failed | "This demo file is damaged." |
| `unsupported-format` | Unknown `format` | "Update the Tapframe player to play this demo." |
| `unsupported-src` | Hosted id used in Phase 1 | "Hosted demos aren't available yet." |
| `same-origin-runtime` | `runtime-origin` equals the page origin, or isn't an http(s) URL | Developer-facing console error; the visitor sees "This demo can't start." |

## React wrapper and WordPress plugin

Both are thin wrappers around the player; neither adds behavior of its own.

### @tapframe/react (Milestone 3)

```tsx
'use client';
export type TapframeProps = {
  src: string;
  device?: string;
  color?: string;
  autoplay?: 'visible' | 'click' | 'off';
  controls?: string;
  poster?: string;
  scale?: 'fit' | number;
  theme?: 'light' | 'dark' | 'auto';
  nav?: 'gesture' | 'three-button';
  startPath?: string;
  runtimeOrigin?: string;
  apiOrigin?: string;
  className?: string;
  style?: React.CSSProperties;
  onReady?: () => void;
  onStart?: () => void;
  onScreen?: (path: string) => void;
  onEnd?: (reason: 'timeout' | 'user', seconds: number) => void;
  onError?: (code: string, message: string) => void;
};
```

- Imports `@tapframe/player` inside `useEffect` (dynamic `import()`), so server rendering in Next.js never touches `customElements`.
- Renders `<tap-frame>` with the props that are set mapped to kebab-case attributes, as strings; `className` is rendered as `class` (React 18 would write `classname` on a custom element; DECISIONS M3.4-c). Never spreads other props and never injects HTML.
- Attaches event listeners through a ref and removes them on unmount or when a callback changes (M3.4-d).
- The forwarded ref is the `<tap-frame>` element (`TapframeElement`); its methods exist once `customElements.whenDefined('tap-frame')` resolves (M3.4-b).
- Ships a JSX type declaration for `tap-frame` in `React.JSX.IntrinsicElements` (React 18.3 and 19 types). Peer dependency `react >=18`. ESM + CJS with a `'use client'` banner.
- Test: renders in the Next.js App Router fixture page `fixtures/next-basic` with no hydration warnings, in `next dev` and `next start`, in 3 browsers.

### WordPress plugin (not built yet)

Folder `wordpress/tapframe/`, PHP 7.4+, WordPress 6.0+.

- **Uploads.** `upload_mimes` filter adds `tapframe => application/zip`; `wp_check_filetype_and_ext` filter accepts `.tapframe` files that sniff as zip.
- **Shortcode.** `[tapframe src="" device="pixel-8" autoplay="visible" controls="restart,back"]`. All attributes pass through `esc_attr`. Output is the `<tap-frame>` tag; the player script is enqueued with `wp_enqueue_script` (CDN URL, `defer`) only on pages that use it.
- **Block.** `block.json` block `tapframe/demo` with a MediaUpload button restricted to zip files, a device select, an autoplay select and a live preview in the editor.
- **Settings page.** Default device, default autoplay, custom runtime origin (for self-hosters).
- Later: submit to the wordpress.org plugin directory.

## Hosted product (not built yet)

The hosted product stores demo files, resolves hosted ids for the player, enforces allowed domains and collects aggregate analytics. It never runs app code. Stack: Next.js App Router on Vercel (`app.tapframe.dev`) and Supabase (Auth, Postgres, Storage, Edge Functions at `api.tapframe.dev`).

### Auth

- Dashboard: Supabase Auth with email magic link and GitHub OAuth.
- CLI (`tapframe login`): device-code flow. `POST /v1/cli/login/start` returns `{ code, verifyUrl }`; the user approves in the browser; the CLI polls `POST /v1/cli/login/poll` until it gets a personal access token. The token is stored in `~/.config/tapframe/credentials.json` (mode 600) and only its sha256 hash is stored server-side.

### Database schema

```sql
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  plan text not null default 'free' check (plan in ('free','indie','studio','agency')),
  created_at timestamptz not null default now()
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles on delete cascade,
  name text not null,
  slug text not null,
  created_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create table demos (
  id text primary key,                 -- 'tf_' + 10-char nanoid
  project_id uuid not null references projects on delete cascade,
  name text not null,
  current_build_id uuid,
  device text not null default 'pixel-8',
  autoplay text not null default 'click',
  controls text not null default 'restart,back',
  created_at timestamptz not null default now()
);

create table builds (
  id uuid primary key default gen_random_uuid(),
  demo_id text not null references demos on delete cascade,
  version text not null,
  build_id text not null,              -- manifest.buildId
  storage_path text not null,          -- demos/<demo_id>/<build uuid>.tapframe
  poster_path text,
  size_bytes bigint not null,
  sha256 text not null,
  manifest jsonb not null,
  status text not null default 'pending' check (status in ('pending','ready','failed')),
  created_at timestamptz not null default now()
);
alter table demos add foreign key (current_build_id) references builds(id) on delete set null;

create table allowed_domains (
  id uuid primary key default gen_random_uuid(),
  demo_id text not null references demos on delete cascade,
  hostname text not null,              -- 'example.com' or '*.example.com'
  unique (demo_id, hostname)
);

create table cli_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  name text not null,
  token_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table daily_stats (
  demo_id text not null references demos on delete cascade,
  day date not null,
  plays integer not null default 0,
  total_seconds bigint not null default 0,
  screens jsonb not null default '{}',   -- { "/premium": 12, ... }
  primary key (demo_id, day)
);
```

**Row level security:** enabled on every table. Owners can select, insert, update and delete rows that chain to their `projects.owner_id`. `daily_stats` is select-only for owners. Public access goes only through Edge Functions using the service role.

**Storage:** private bucket `demos` (files); public bucket `posters`.

### API (Edge Functions)

| Endpoint | Auth | Behavior |
| --- | --- | --- |
| `POST /v1/builds/init` | CLI token | Body `{ projectSlug, demoId?, size, sha256, manifest }`. Checks plan limits, creates the demo if needed and a `pending` build. Returns `{ buildId, demoId, uploadUrl }` (signed upload URL, 15 min) |
| `PUT <uploadUrl>` | signed URL | Direct upload to Storage |
| `POST /v1/builds/{id}/complete` | CLI token | Checks the object exists and its size matches; marks `ready`; sets `current_build_id`; returns the embed snippet |
| `GET /v1/demos/{id}` | public, CORS | Reads the request's `Origin`; allowed if the hostname matches `allowed_domains` (a demo with no domains allows all) or is `localhost`. Returns `{ name, device, autoplay, controls, posterUrl, fileUrl, buildId, branding }`, where `fileUrl` is a signed URL valid 10 minutes and `branding` is false on paid plans. Not allowed → 403 `{ code: 'domain-not-allowed' }`. `Cache-Control: no-store` |
| `POST /v1/events` | public, CORS | Body `{ demoId, buildId, sessionId, events: [{ name, path?, seconds? }] }`. Upserts `daily_stats`: `start` adds a play, `end` adds seconds, `screen` increments `screens[path]`. Stores no IP address and sets no cookies |
| `POST /v1/cli/login/start`, `/poll` | none | Device-code flow above |

Put Cloudflare in front of `api.tapframe.dev` with a rate limit of 60 requests per minute per IP on public endpoints.

### Player integration

- A hosted id triggers `GET /v1/demos/{id}`, then the normal load path with `fileUrl`.
- If `branding` is true (and always for self-hosted files), the player shows a small "Powered by Tapframe" link under the frame.
- Hosted demos send `start`, `screen` and `end` to `/v1/events` with `navigator.sendBeacon` (batched, flushed on `end` and `pagehide`).

### Dashboard pages

| Route | Content |
| --- | --- |
| `/login` | Magic link, GitHub |
| `/projects` | Project list, create project |
| `/projects/[slug]` | Demos in the project |
| `/demos/[id]` | Plays and average time (last 30 days), top screens, embed code with copy button, live preview, builds list with "Make current" |
| `/demos/[id]/settings` | Device, autoplay, controls, allowed domains, delete |
| `/settings/tokens` | Create and revoke CLI tokens |
| `/billing` | Plan, upgrade, invoices |

### Plan limits (enforced in `builds/init` and `demos/{id}`)

| Plan | Hosted demos | Branding |
| --- | --- | --- |
| Free | 0 (self-host only) | Badge shown |
| Indie | 5 | No badge |
| Studio | Unlimited | No badge, custom frames |
| Agency | Unlimited | White-label |

## Testing and CI

Every package has unit tests, and two fixture apps are built and played end to end in CI. A milestone is done only when its E2E suite passes in Chromium, Firefox and WebKit.

### Fixture apps

**`fixtures/expo-basic`** (latest Expo SDK, expo-router; a standalone npm project with exact versions and a committed `package-lock.json`, installed with `npm ci`; not a pnpm workspace package):

- Home screen titled "Tapframe Fixture" with one button per shim: Haptics, Notify, Camera, Location, Share, Buy, Sign in, Save image, Biometric, Sensors; where one shim covers two packages, each package has one: Buy (react-native-iap), Subscribe and Restore (react-native-purchases), Sign in (Google) and an `AppleAuthenticationButton` (M3.5-f).
- Each button writes its result into a visible `<Text testID="result">` as `<Label>: <result>`. Share shows `Share: closed` once the sheet closes: `expo-sharing`'s `shareAsync` doesn't say whether the visitor shared or dismissed, and the shim doesn't invent a result.
- A counter stored with AsyncStorage ("Count: N").
- A `fetch` to `https://api.fixture.test/hello` whose response is recorded in `seed/network.har`; the result is shown on screen.
- A second screen `/details` (routing test) and `/settings/delete-account` (excluded route test).

**`fixtures/flutter-basic`**: the same screens and buttons using the Flutter plugins from the Shims section, plus a long `ListView` for the drag-to-scroll test. A standalone Flutter project (exact versions, the plugin releases the shims vendor, committed `pubspec.lock`) built with **Flutter 3.50.1**, since 8 of the 13 shims need 3.41 or newer (DECISIONS M2.6-a). Buttons: Haptics (`vibration`), Notify (`flutter_local_notifications`), Camera (`image_picker`), Location (`geolocator`), Share (`share_plus`; "Share: closed" when dismissed), Buy (`in_app_purchase`), Sign in (`google_sign_in`), Biometric (`local_auth`) and Sensors (`sensors_plus`); no Save image, as no Flutter plugin maps to `media-library` in v1. The counter uses `shared_preferences`, the fetch `package:http`, routes `/details` and `/settings/delete-account` (path URL strategy), and a "Demo: true" line shows `Tapframe.isDemo`. The fixture keeps Flutter's semantics tree on (`ensureSemantics()`) and tags widgets with `Semantics(identifier:)`, so the tests find them by the `flt-semantics-identifier` attribute (DECISIONS M2.6-d).

**`fixtures/expo-monorepo`** (an npm workspace with a committed `package-lock.json`; hoisted dependencies): the Expo app `apps/demo` imports the workspace package `packages/greeting`. Its E2E (`e2e:expo-monorepo`) builds the app and plays it in Playwright (DECISIONS M3.3-e).

**`fixtures/next-basic`** (Next.js App Router, exact versions; a pnpm workspace package, unlike the other fixtures, so it uses the local `@tapframe/react` and `@tapframe/player` builds; DECISIONS M3.4-e): `/` renders `<Tapframe>` from a client component with every callback and lists each event on the page, with "Hide demo" (unmount) and "Stop demo" (`ref.current.stop()`); `/plain` renders `<Tapframe>` straight from a server component. `scripts/make-demo.mjs` packs `public/demo.tapframe` with `@tapframe/core`. Its E2E (`pnpm --filter tapframe-fixture-next-basic e2e`) runs against `next dev` (:4290) and `next build` + `next start` (:4292), with the runtime from `tapframe serve-runtime` (:4291).

### Unit tests (Vitest)

| Package | What to test |
| --- | --- |
| `schema` | Valid and invalid manifests, config files, bridge envelopes |
| `core` | Pack then unpack round trip; `manifest.json` is the first entry; hashes; path safety (`..`, absolute paths, symlinks rejected); size limits |
| `cli` | Argument parsing, exit codes, `init` doesn't overwrite config, `.gitignore` update |
| `adapter-expo` | `scan()` on fake `package.json` + `node_modules` trees; config wrapper generation; metro config generation; shim map |
| `adapter-flutter` | `scan()` on fake `pubspec.yaml`, `pubspec.lock`, `package_config.json`; override merging; entrypoint generation |
| `runtime` | HAR key normalization and matching; routing decisions (pure functions extracted from `sw.js`); session map persistence |
| `player` | Scaling math; attribute parsing; state machine transitions; status bar clock format; message validation rejects wrong source or origin |

### End-to-end (Playwright)

Setup: build the fixture with the CLI, start `tapframe preview --no-open --file <fixture.tapframe>` (playground on 4280, runtime on 4281), open the playground page.

| Test | Steps | Pass when |
| --- | --- | --- |
| Loads | Click the poster | "Tapframe Fixture" visible inside the iframe within 5 s |
| Haptics | Tap Haptics | Stage gets the `shaking` class |
| Notification | Tap Notify | Banner with the fixture's title is visible in the player |
| Share | Tap Share, choose Close | The player's share sheet closes and the result shows "Share: closed" |
| Purchase | Tap Buy, choose Buy | Result shows "purchased" |
| RevenueCat (Expo) | Tap Subscribe, choose Cancel; tap again, choose Buy | "Subscribe: cancelled", then "Subscribe: pro active" |
| Shared purchases (Expo) | Tap Buy (choose Buy), then Restore | "Restore: fixture.pro" |
| Apple sign in (Expo) | Tap the Apple button | "Apple sign in: signed in as Demo User" |
| Sensors | Tap Sensors | Reading from `options.values` (Expo: in g) |
| Camera | Tap Camera | Result shows the sample image size |
| Storage | Tap counter twice, restart | Count resets to the seed value |
| Network replay | Open home | Recorded response text visible; no real request leaves the test (assert with route interception) |
| Routing | Open details, press back control | Back on home; `screen` events fired for both |
| Excluded route | Navigate to `/settings/delete-account` | Toast "Not available in this demo", still on previous screen |
| Record | `tapframe record --hosts api.fixture.test` on a copy of each fixture, API answered by a local stand-in, stop with q | One entry, no cookie/API-key headers or values saved or printed; the built copy shows the recorded text in preview with no external request |
| Timeout | Playground sets `__testSessionMs = 3000` on the player | "Demo ended" overlay and `end` event with reason `timeout` |
| Drag scroll (Flutter) | Mouse drag on the list | List offset changes |
| Mobile mode | Playwright iPhone device profile | Poster card and "Open demo" overlay instead of the frame |
| Two demos | Playground with two players | Each keeps its own counter |

### First-load measurement

The 3-second first-load goal is measured as: time from the play click to `app.started`, in `tapframe preview`, Chromium, browser cache cleared, no network throttling, 5 runs, **median** reported. Each run also logs a breakdown per phase: file fetch, unzip + hash check, worker cache write, app boot. Milestone 1 reports the numbers for `fixtures/expo-basic` and MommyColor. If the median is over 3 s, report the breakdown and stop; optimizing needs approval first.

**Flutter apps (DECISIONS M2.1-g):** `app.started` arrives 0.6–1.4 s before Flutter draws anything, so for Flutter the user-facing measure is the play click to **Flutter's first visible frame**, with the same conditions and the same 3 s goal. `app.started` stays a separate lifecycle event and is still reported next to it. A median over 3 s is recorded as a performance gap (Spike 2: Flutter 3.50.1 at about 4 s) and optimised in a later approved task; the goal is not changed to fit. The first frame is Flutter's own `flutter-first-frame` window event, noted by an init script in the app frame; `app.started` over 3 s fails the test as for Expo, a first frame over 3 s is an annotation. Timing tests run without Playwright tracing (it records the file download and added ~1.6 s per run) and after one uncounted warm-up run (DECISIONS M2.6-c).

### Visual tests

`toHaveScreenshot` for the player chrome only (frame, status bar, sheets, banners) for each device and look, with the iframe replaced by a solid color.

### Size budgets

`size-limit` in CI: `player.js` ≤ 40 KB gzipped, `client.js` ≤ 15 KB gzipped, `runtime.js` + `sw.js` ≤ 30 KB gzipped.

### GitHub Actions

| Workflow | Trigger | Jobs |
| --- | --- | --- |
| `ci.yml` | every push and PR | install, lint, typecheck, unit tests, build packages, size-limit; runs on `ubuntu-latest` and `windows-latest` |
| `e2e.yml` | PR and main | build `expo-basic` (Node; from Milestone 1), build `flutter-basic` (Flutter 3.50.1 via `subosito/flutter-action`; from Milestone 2), Playwright on 3 browsers |
| `release.yml` | push to main | Changesets version PR; on merge, publish (Release section). Not created yet |

## Release and distribution (not built yet)

**Phase 1: nothing is published.** All packages are used through pnpm workspaces inside the monorepo. To try the CLI on a real project (for example MommyColor), run `pnpm --filter tapframe build`, then `npm link` inside `packages/cli`, and use `tapframe` from the app's folder. To try the player on a local test site, serve `packages/player/dist/player.js` and run `tapframe serve-runtime`.

**Later:** one merge of the Changesets version PR publishes everything: npm packages, CLI binaries, Homebrew and Scoop manifests, pub.dev packages, the player on the CDN and the runtime.

### npm

- `changeset publish` with `npm publish --provenance` for every public package in the npm names table.
- Pre-1.0 releases use the `beta` dist-tag; 1.0 moves to `latest`.

### CLI binaries

- Matrix job runs `bun build packages/cli/src/index.ts --compile --target=<target> --outfile tapframe-<os>-<arch>` for `bun-darwin-arm64`, `bun-darwin-x64`, `bun-linux-x64`, `bun-linux-arm64`, `bun-windows-x64`.
- Assets (`rn-shims/`, `dart-shims/`, `fonts/`, `runtime-preview/`) are embedded in the binary. Spike 4 confirms embedding works; fallback: download a versioned assets tarball to `~/.tapframe/assets/<version>/` on first run and verify its sha256.
- Upload binaries and `SHA256SUMS` to the GitHub release.
- macOS: sign and notarize when an Apple Developer account is available; until then document `xattr -d com.apple.quarantine`.

### Homebrew and Scoop

- Repo `tapframe/homebrew-tap`: formula `tapframe.rb` with URLs and sha256 for both macOS arches and Linux. The release workflow opens a commit updating version and hashes. Install: `brew install tapframe/tap/tapframe`.
- Repo `tapframe/scoop-bucket`: `tapframe.json` manifest updated the same way. Install: `scoop bucket add tapframe https://github.com/tapframe/scoop-bucket` then `scoop install tapframe`.

### pub.dev

- `dart/tapframe_flutter` published with `dart pub publish` from CI using a verified publisher (the product domain). Each shim package is named after the plugin it stands in for (`image_picker`, …), so the shims can't be published to pub.dev under those names; they ship inside the CLI only (DECISIONS M2.4-f). Publishing them separately would need new names and is an open item for the release phase.
- The CLI embeds the same version of the Dart shim sources, so builds work offline and stay matched to the CLI version.

### CDN (player)

- Cloudflare Pages project `tapframe-cdn` at `cdn.tapframe.dev`.
- Each release uploads `player@<version>/player.js` (immutable) and updates `player@<major>/player.js` (5-minute cache).
- jsDelivr serves the npm package automatically as a fallback: `https://cdn.jsdelivr.net/npm/@tapframe/player@1/dist/player.js`.

### Runtime

- Deploy `packages/runtime` to `run.tapframe.dev` on every release.
- The runtime must keep playing every format-1 file and work with every player 1.x. A breaking runtime change requires a new major version of the player and a new runtime path (`run.tapframe.dev/v2/`).

### Versioning policy

- Semver for all packages. The CLI, player, runtime and shims share one version number to keep support simple.
- The file `format` number changes only when old players can't read new files.

## Milestones

Work top to bottom. Each milestone ends with its acceptance check; don't start the next one until it passes. Phase 1 runs entirely on a developer's machine: no deployment, no publishing, no accounts. Durations are estimates for one developer working with an AI assistant.

## Phase 1: Core

### Milestone 0: Foundations (week 1)

- [ ] Create the monorepo exactly as in the repo layout; pnpm, Turborepo, TypeScript base config, ESLint, Prettier, lint-staged
- [x] Pick the CLI framework and write it into this spec: citty (2026-11-20)
- [ ] `packages/schema`: manifest, config, bridge envelope and message schemas with unit tests
- [ ] `packages/devices`: `devices.json` with the 4 presets and frame geometry; draw the generic frame SVGs
- [ ] `apps/playground`: static page wired to `packages/player/dist/player.js` (it plays demos once the player exists in Milestone 1)
- [ ] `ci.yml` running lint, typecheck and unit tests (CI is fine in Phase 1; it builds and tests, it doesn't publish)
- [ ] Run Spikes 1 and 3; record results in the Spikes section

Acceptance: CI is green, the schema tests pass, and the spike results are written down.

### Milestone 1: Expo end to end (weeks 2 to 5)

- [ ] `packages/core`: pack and unpack, hashes, path safety, temp workspace helper
- [ ] CLI `init`, `doctor`, `build` with exit codes and plain-English errors
- [ ] `adapter-expo`: detect, toolchain check, app info, scan, config wrapper, metro wrapper, export, verify
- [ ] `bridge-client` and the RN shims: storage, secure-storage, haptics, notifications, camera (expo-camera, expo-image-picker), location, share, purchases (react-native-iap), auth (google-signin), media-library, biometrics, filesystem
- [ ] Generic `noop` shim
- [ ] `packages/runtime`: runtime.html, runtime.js, sw.js (session map, routing, CSP, HAR replay), client.js (all 10 responsibilities)
- [ ] Player: element, attributes, lifecycle, frames, status and bottom bars, scaling, acting out every bridge message, controls, error states
- [ ] CLI `preview` (two local servers) and `serve-runtime`
- [ ] `fixtures/expo-basic` and the Expo E2E tests, with `e2e.yml`
- [ ] Size budgets in CI

Acceptance: `fixtures/expo-basic` passes every E2E test in 3 browsers, and MommyColor, built with the linked CLI, plays in `tapframe preview` with no console errors and a first load under 3 seconds.

### Milestone 2: Flutter end to end (weeks 6 to 9)

- [ ] Run Spike 2 first
- [ ] `adapter-flutter`: detect, toolchain, app info, scan, overrides, entrypoint, build, service worker removal
- [ ] `dart/tapframe_shims`: every plugin in the Flutter plugin map
- [ ] `dart/tapframe_flutter` (`Tapframe.isDemo`), used from the monorepo by path
- [ ] Client script: Flutter touch conversion
- [ ] `fixtures/flutter-basic` and the Flutter E2E tests

Acceptance: `fixtures/flutter-basic` passes E2E in 3 browsers, including drag scrolling.

### Milestone 3: Core polish (weeks 10 and 11)

- [ ] Phone and tablet full-screen overlay mode
- [ ] `tapframe record` (HAR recording proxy)
- [ ] Monorepo (hoisted `node_modules`) support in the Expo adapter
- [ ] `@tapframe/react` with the `fixtures/next-basic` page
- [ ] Remaining RN shims: react-native-purchases, expo-apple-authentication, expo-sensors (and the fixture's Sensors button)
- [ ] README for every package and a local quick-start guide (link the CLI, build, preview, embed on a local page)

Acceptance (end of Phase 1): on a clean machine, following only the local quick start, someone can build an Expo app and a Flutter app (`examples/expo-sample` and `examples/flutter-sample`, replacing MommyColor and the D7 app: DECISIONS M3.7-a), and see both playing inside phone frames on a plain local HTML page, using `tapframe serve-runtime` as the runtime origin, with every shim behaving as specified.

## Later: Business (don't start until Phase 1 is accepted)

Listed only so the order is clear. Each item gets its own detailed plan when that work begins.

1. **Release and hosting:** secure the Tapframe domain and package names; publish to npm, pub.dev, Homebrew and Scoop; standalone binaries (Spike 4); deploy the runtime to `run.tapframe.dev` and the player to `cdn.tapframe.dev`.
2. **Hosted product:** Supabase schema, Edge Functions, dashboard, `tapframe login` and `publish`, hosted ids in the player, allowed domains, analytics, billing, branding badge.
3. **WordPress and launch:** WordPress plugin, landing page with a live MommyColor demo, 1.0 release.

## Spikes and open questions

These are the riskiest assumptions in the spec. Prove each one in a throwaway branch before building on it, and write the result under its heading. If a spike fails, stop and update this spec before continuing.

### Spike 1: Expo build in a temp workspace (Milestone 0)

- Use a throwaway Expo app (SDK 52+), not the fixture.
- Copy it without `node_modules`, link `node_modules` (directory junction on Windows), and run `expo export --platform web` with `baseUrl: "/app"` and `web.output: "single"`.
- Swap `expo-haptics` for a dummy file through `resolver.resolveRequest` and confirm the bundle contains the dummy.
- The dummy lives outside the project and imports `react`; resolve requests coming from the shims folder as if they came from the project root, and confirm the bundle contains a single copy of React.
- Serve the output under `/app/` from a static server and confirm deep links work with an index fallback.
- Measure bundle size of the throwaway app.
- Try overriding system font names with `@font-face` (for example `Segoe UI` → Roboto) inside the app frame and note which browsers respect it.
- Result (2026-11-20, Windows 11, Node 22.18, throwaway app from `create-expo-app@5.0.0 --template default`: Expo SDK 58.0.26, React 19.3, react-native 0.88.1, expo-router, plus `expo-haptics`). **Go, with two adapter findings (below).**

  | Check | Result |
  | --- | --- |
  | Copy to `<project>/.tapframe/build-<id>/` without the excluded folders; `node_modules` as a directory junction | ✔ export works through the junction (55–63 s with `--clear`) |
  | `app.json` override `experiments.baseUrl: "/app"` + `web.output: "single"` (template default is `"server"`) | ✔ every `src`/`href` in `index.html` starts with `/app/` |
  | `resolveRequest` swaps `expo-haptics` for a dummy outside the project | ✔ dummy in the bundle, no real `expo-haptics` sources; tapping the button runs the dummy in Chromium, Firefox and WebKit |
  | Single React copy (R2), with a second React placed next to the shim | Without the fix: **2 copies**. With "resolve requests from the shims folder as if from the project root": **1 copy** ✔ |
  | Served under `/app/` with an index fallback | ✔ home and the deep link `/app/explore` render in all 3 browsers, no console errors |
  | Spec's worker HTML CSP (no `'unsafe-eval'`) | ✔ app runs in all 3 browsers; header confirmed on home and deep link. `'unsafe-eval'` not needed for Expo |
  | Bundle size (default template) | JS: 6 files, 2.0 MB raw / **512 KB gzip**; 44 files in total including source maps |
  | Real project untouched (rule 6) | ✔ `app.json` unchanged, no `metro.config.js`; deleting the workspace removed the junction without touching the real `node_modules` |
  | Paths over 260 chars (Windows long paths disabled on this machine) | ✔ longest output path 284 chars; Node and Metro handled it |

  **Font override** (`@font-face` with a system font's family name, tested via text width):

  | Family | Chromium | Firefox | WebKit |
  | --- | --- | --- | --- |
  | `Segoe UI`, `Arial`, `Roboto`, `-apple-system`, `BlinkMacSystemFont` | replaced | replaced | replaced |
  | `system-ui` (generic) | kept | kept | replaced |
  | `sans-serif` (generic) | kept | kept | kept |

  **Adapter findings (approved 2026-11-20; now in Expo adapter › checkToolchain; fonts now client.js responsibility 10):**
  1. Expo SDK 58 requires Node `^22.13`. `checkToolchain` should check Node against the `engines.node` of the project's installed `expo` package, not a flat "Node 20+".
  2. `@expo/metro-runtime` is installed only as an indirect dependency (it isn't in the template's `package.json`). `checkToolchain` should check it by resolving it from the project, not by reading `package.json`.

  Timings: cold headless first loads from a local server were 0.7–1.4 s in Chromium, 1.9–3.0 s in Firefox and 1.5–7.6 s in WebKit (Windows). The 3 s first-load goal gets a proper measurement in Milestone 1 with the real runtime.

### Spike 2: Flutter release web build (before Milestone 2)

- `--base-href /app/`, `--no-web-resources-cdn`, and removing Flutter's service worker on the minimum supported Flutter version and the latest stable.
- Does `debugDefaultTargetPlatformOverride` set in a generated entrypoint affect a release web build?
- Does a `dependency_overrides` path package named `image_picker` replace the federated plugin cleanly?
- Does Flutter web accept re-dispatched `PointerEvent`s with `pointerType: 'touch'` for drag scrolling?
- First-load size and time for `fixtures/flutter-basic` with CanvasKit.
- Result (2026-11-27, Windows 11, Flutter 3.22.3 / Dart 3.4.4 and 3.50.1 / Dart 3.14.0 (stable, 2026-11-20), Playwright 1.65.1). `fixtures/flutter-basic` doesn't exist yet (M2.6), so a throwaway app was used: a 200-item list, an `image_picker` call, the platform as Flutter sees it. Each build was packed with `@tapframe/core` as the CLI does (client injected, `app/` prefix) and played in `tapframe preview`. **Go, with the changes below. Approved by the user 2026-11-27: DECISIONS M2.1-a…d, f, g, h; M2.1-e (the two flag rules) awaits final approval.** Applied to the Flutter adapter's checkToolchain, build steps 3, 5 and 6, client.js and First-load measurement.

  | Check | 3.22.3 | 3.50.1 |
  | --- | --- | --- |
  | Spec build command (step 5) accepted | ✔ | ✔ |
  | `--no-web-resources-cdn`: CanvasKit loaded locally (no request leaves localhost) | ✔ | ✔ (`useLocalCanvasKit: true`) |
  | Fallback font | ✘ Roboto fetched from `fonts.gstatic.com`; the runtime CSP blocks it and **no text renders**. ✔ when the build declares a `Roboto` font family (bundled TTF) | ✔ Flutter ≥ 3.47 bundles Roboto itself in no-CDN builds |
  | Remove Flutter's service worker (delete `flutter_service_worker.js`, drop `serviceWorkerSettings` from `_flutter.loader.load` in `flutter_bootstrap.js`) | ✔ only the runtime's `sw.js` registered | ✔ (Flutter's worker is a self-unregistering stub, deprecated) |
  | `debugDefaultTargetPlatformOverride` in the generated entrypoint, release build | **✘ app never starts** (uncaught `null`) | **✘ app never starts** ("Cannot modify debugDefaultTargetPlatformOverride in non-debug builds") |
  | `dependency_overrides` path package `image_picker`: resolves, builds, `image_picker_for_web` / platform interface absent from `package_config.json` and `main.dart.js`, call reaches the stand-in | ✔ | ✔ |
  | `--dart-define=TAPFRAME=true` visible to the app | ✔ | ✔ |
  | Mouse drag scrolls the list (Chromium, Firefox, WebKit) | ✘ (as expected) | ✘ (as expected) |
  | Mouse pointers re-dispatched as `pointerType: 'touch'` (capture phase, on `composedPath()[0]`) scroll the list | ✔ 3 browsers | ✔ 3 browsers |
  | `.tapframe` size (unpacked) | 7.8 MB (23 MB) | 14.5 MB (42 MB; pack warns > 10 MB) |
  | First load, Chromium, 5 runs, median: play click → `app.started` / → first Flutter frame | 2.0 s / 2.8 s (with Roboto) | 2.6 s / 4.0 s |
  | First-load breakdown (median): fetch · unzip + hash · cache write · app boot | 76 · 991 · 200 · 500 ms | 124 · 1193 · 356 · 523 ms |

  **Findings to carry forward:** `app.started` fires before Flutter draws its first frame (0.8–1.4 s later), so the 3 s goal is met on the spec's metric but not on what a visitor sees with 3.50.1. Of 3.50.1's 42 MB, 8.6 MB are `*.symbols` files and 16.5 MB are renderer variants (`skwasm*`, `wimp`, `webparagraph`) that a non-`--wasm` build likely doesn't load (not verified). 3.22.3 defaults to `--web-renderer auto` (CanvasKit on desktop); the flag and `--pwa-strategy` no longer exist in 3.50.1, which adds `--web-content-hash` and `--[no-]wasm-dry-run`. Dart 3.4's `js_interop` rejects `.toJS` on functions returning `Future` (3.14 allows it), so Dart shims must be written against the minimum Dart. `package:flutter/material.dart` is deprecated since 3.47 in favour of the `material_ui` package (still works). Only Latin text was tested: Noto fallback fonts for other scripts and emoji would still be fetched from gstatic and blocked.

  **Final checks (2026-11-27, same harness, same packed builds, `tapframe preview`):** 3.22.3 + Roboto and 3.50.1 both render, see `TAPFRAME=true`, reach the `image_picker` stand-in, register only the runtime's `sw.js`, make no request outside localhost and scroll with the touch conversion (not with plain mouse drag) in Chromium, Firefox and WebKit. First load, Chromium, median of 5, click → `app.started` / → first frame: 3.22.3 + Roboto 1.6 s / 2.2 s; 3.50.1 2.6 s / 4.1 s (runs 2.8–5.3 s to first frame). Both runs agree with the table: 3.22.3 meets the 3 s goal on both measures, 3.50.1 only on `app.started`.

  **Renderer and flag checks (2026-11-27, build served at `/app/` with every non-local request blocked, Playwright device profiles):**

  | Build | Desktop Chromium | Chromium, Pixel 7 profile | Desktop Firefox |
  | --- | --- | --- | --- |
  | 3.22.3, default renderer (`auto`) | CanvasKit, local | **HTML renderer** (no CanvasKit; DOM text in the host's system font, not Roboto); renders | CanvasKit, local |
  | 3.22.3, `--web-renderer canvaskit` | **✘ app never starts**: CanvasKit fetched from `www.gstatic.com` despite `--no-web-resources-cdn` (the local `canvaskit/` files are in the build but not used) | ✘ same | ✘ same |
  | 3.50.1, `--no-wasm-dry-run` | CanvasKit, local; the "Wasm dry run" message is gone from the build output | CanvasKit, local | CanvasKit, local |

  The iPhone 15 profile (Playwright WebKit on Windows) started in every build, but its request log was inconsistent between runs, so no renderer conclusion is drawn for it. The `--no-wasm-dry-run` build was not faster (166 s against 81 s for the earlier build with the dry run; one run each, so no timing claim either way).

  **Not tested:** real Safari / iOS and real Android phones (D9); `--wasm` builds; non-Latin text and emoji; the user's own Flutter app (D7).

### Spike 3: Service worker in a cross-origin iframe (Milestone 0)

- Register a worker from an iframe on `localhost:4281` embedded in a page on `localhost:4280`, then with two different local hostnames (for example localhost and 127.0.0.1); testing on real domains over HTTPS waits for later.
- Test Chrome, Firefox, Safari (macOS and iOS) and each browser's private mode. Record where it fails.
- Confirm `resultingClientId` and `clientId` mapping, Cache Storage writes of 20 MB, and that the iframe's `contentWindow` stays reachable after `location.replace`.
- Build the "Open demo in a new tab" fallback and confirm it works where the iframe path fails.
- Result (2026-11-20, Windows 11, Playwright 1.65.1: Chromium 159, Firefox 159, WebKit 27.2; plus installed Chrome 157 and Edge 157). **Go, with one required change (below).**

  | Check | Chromium / Chrome / Edge | Firefox (Playwright build) | WebKit (Playwright, Windows) |
  | --- | --- | --- | --- |
  | Worker registers and controls an iframe on `localhost:4281` inside `localhost:4280` (same-site, cross-origin) | ✔ | ✔ | ✔ |
  | Same with `127.0.0.1:4281` inside `localhost:4280` (cross-site, storage partitioned) | ✔ | ✔ | ✔ |
  | Session map: navigation keyed by `resultingClientId`, subresources found by `clientId`, map persisted in `tapframe-meta` | ✔ | ✔ | ✔ |
  | 20 MB written to Cache Storage from transferred buffers | ✔ 0.2–0.3 s | ✔ 0.3–0.9 s | ✔ 0.1–2.4 s |
  | SPA fallback: unknown `/app/` route with `Accept: text/html` → `index.html` | ✔ | ✔ | ✔ |
  | `event.source === iframe.contentWindow` still true after `location.replace` | ✔ | ✔ | ✔ |
  | New-tab fallback (`window.open`, messages via `window.opener`) | ✔ | ✔ with the change below | ✔ |
  | **Repeat visit** (registration already exists): new page load is controlled | ✔ | **✘ not controlled, even after the reload** | ✔ |
  | Repeat visit with the explicit-claim step below | ✔ (not needed) | ✔ iframe and new tab | ✔ (not needed) |

  Ephemeral (incognito-like) and persistent profiles gave the same results.

  **Required change (approved 2026-11-20; now in Session flow step 2):** if the page isn't controlled once `navigator.serviceWorker.ready` resolves, post `{ type: 'claim' }` to `registration.active`. The worker calls `clients.claim()`, which fires `controllerchange`. Only if that fails within ~1.5 s does the runtime reload once, and only after that does it report `sw-unavailable`. Without this step, every repeat visit fails in Firefox.

  **Not tested:** real Safari on macOS and iOS (no Apple hardware, D9). Desktop Firefox outside Playwright (not installed; the repeat-visit failure may be specific to Playwright's Firefox build, but the claim step is harmless either way). Real private-browsing windows (Firefox has historically restricted service workers in private mode). HTTPS on real domains (not built yet).

### Spike 4: Standalone CLI binary (not built yet)

- `bun build --compile` of a small CLI that spawns `npx` and `flutter`, reads embedded asset files, and writes a zip, on macOS, Windows and Linux.
- Result: *not run yet*

### Open questions

**Phase 1**

- [x] Minimum supported Expo SDK and Flutter versions: Expo SDK 52+, Flutter 3.22+ (Flutter confirmed in Spike 2)
- [x] Default location coordinates for the location shim: 51.5072, -0.1276
- [x] iOS-look font: Inter as the stand-in (Apple's SF fonts can't be redistributed)

Decisions and spec changes made on 2026-11-20 are logged in `docs/DECISIONS.md`.

**Decide later**

- [ ] Secure the tapframe domain and confirm the npm, pub.dev and GitHub names are free
- [ ] Billing provider for a business based in India: Razorpay, Lemon Squeezy or Paddle
- [ ] Whether the Free plan gets one hosted demo for discovery
