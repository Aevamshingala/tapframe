---
title: Architecture
description: The pieces of Tapframe, where each runs, the trust boundaries between them, and how the packages depend on each other.
order: 10
---

# Architecture

The host page only **draws the phone and relays messages**. All app code runs inside a **sandboxed
iframe on a separate runtime origin**, served by a **service worker** from the unpacked file.
Build-time pieces (CLI, adapters, shims) produce the file; run-time pieces (player, runtime, client
script) play it.

## Shape of the system

```mermaid
flowchart LR
  subgraph BUILD["Build time · developer machine"]
    CLI["tapframe CLI<br/>config · adapter · core.pack"]
    AD["adapter-expo / adapter-flutter<br/>temp copy → framework web build<br/>native modules → shims"]
    CLI --> AD
  end
  FILE[(".tapframe<br/>zip")]
  AD --> FILE

  subgraph HOST["Host page · any origin (e.g. :4280)"]
    P["&lt;tap-frame&gt; player<br/>shadow DOM: frame, status bar,<br/>sheets, banners, controls"]
  end
  subgraph RT["Runtime origin (e.g. :4281) · sandboxed iframe"]
    R["runtime.html / runtime.js<br/>register sw.js, unzip, validate,<br/>hash check, hand files to SW"]
    SW["sw.js<br/>Cache Storage per session,<br/>routing, CSP, session.js, HAR replay"]
    APP["app frame<br/>session.js → client.js → compiled app<br/>(shims call window.__tapframe.send)"]
    R --> SW --> APP
  end
  FILE -- "fetch(src)" --> P
  P -- "postMessage runtime.load (file transferred)" --> R
  APP -- "bridge messages (haptics, share, purchase…)" --> P
  P -- "replies, system.back / navigate / reset" --> APP
```

| Piece                           | Runs                                             | Package                                                                              |
| ------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| CLI + adapters                  | Developer's computer, once per build             | `packages/cli`, `packages/adapter-expo`, `packages/adapter-flutter`, `packages/core` |
| Shims                           | Compiled into the app bundle                     | `packages/shims-react-native` (+ `bridge-client`), `dart/tapframe_shims`             |
| Player                          | Host page                                        | `packages/player` (+ `devices`)                                                      |
| Runtime (`runtime.js`, `sw.js`) | Runtime-origin iframe (local servers in Phase 1) | `packages/runtime`                                                                   |
| Client script (`client.js`)     | App frame, before any app code                   | `packages/runtime`                                                                   |
| Hosted API + dashboard          | Vercel + Supabase                                | not built                                                                            |

## Build time

```mermaid
flowchart TD
  A[tapframe build] --> B[1 · load + validate tapframe.config.json]
  B --> C[2 · detect framework: Expo / RN first, then Flutter]
  C --> D[toolchain check]
  D --> E[4 · scan dependencies → stop on blocking]
  E --> F[app info + seed paths checked]
  F --> G["3 · temp workspace &lt;project&gt;/.tapframe/build-&lt;ULID&gt;/"]
  G --> H["5 · adapter.build → webDir built for /app/"]
  H --> I["6 · injectClient: session.js + client.js first in index.html"]
  I --> J[7 · seed files + poster]
  J --> K["8 · manifest.json + hashes.json, clean seeds (SEC-R3), zip"]
  K --> L["9 · dist/&lt;id&gt;-&lt;version&gt;-&lt;short&gt;.tapframe"]
  L --> M[10 · delete workspace unless --keep-temp]
```

Every check that can fail quickly (config, framework, toolchain, scan, app info, seed paths) runs
**before** the workspace is created, so mistakes fail in seconds and nothing is copied for a build
that can't succeed. Details: [CLI reference › tapframe build](../guides/cli.md#tapframe-build).

## Run time

1. The **player** fetches the `.tapframe` file, reads its manifest (only to decide the camera
   permission), creates the iframe and waits for `runtime.ready`.
2. The **runtime page** (`runtime.html` + `runtime.js`) registers the service worker, validates
   and unzips the file, checks every hash, and posts the files to the worker.
3. The **service worker** stores them in Cache Storage under a fresh session id, then serves the app
   at `/app/…` as if it were a website: one cache per session, an SPA fallback to `index.html`, a CSP
   on every HTML page, generated boot data at `/__tapframe/session.js`, and HAR replay for
   cross-origin requests.
4. The runtime page navigates itself to `/app<startPath>?__s=<sessionId>`. The app frame loads
   `session.js` (boot data) and `client.js` before any app script.
5. **client.js** isolates storage, connects the app to the player, reports routes, emulates touch
   and sets the look font. Shims inside the app call `window.__tapframe.send(...)`.
6. The **player** acts out each bridge message (shake, banner, sheet, toast…) and replies.

Step-by-step detail with timeouts: [How a demo plays](how-a-demo-plays.md).

## Trust boundaries

| Boundary                    | Is it a security boundary? | Enforced by                                                                                                                                                                            |
| --------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host page ↔ demo**        | **Yes**                    | Different origins; iframe sandbox (no top navigation); postMessage source + origin checks on both sides; the player refuses a same-origin runtime                                      |
| Runtime ↔ demo app          | No                         | Same origin by design (the worker must serve the app)                                                                                                                                  |
| **Demo ↔ demo**             | **No**                     | client.js keeps honest demos apart (in-memory storage, IndexedDB prefixes). A malicious demo can reach another open demo. Use separate runtime origins for unrelated projects (SEC-R1) |
| **Demo ↔ network**          | **Yes**                    | Service worker routing + CSP `connect-src`: only recorded origins (replay) or listed hosts (live)                                                                                      |
| **CLI ↔ developer project** | **Yes**                    | The CLI reads the project and writes only to `<project>/.tapframe/` and the output file                                                                                                |

**Why a separate runtime origin.** The iframe needs `allow-same-origin` so the service worker and
Cache Storage work. That flag is safe only because the iframe's origin is ours, never the host
site's. So the runtime is never served from a host page's origin, and the player refuses to start
if `runtime-origin` equals `location.origin`. See [Security](../security.md).

## Package dependency graph

```mermaid
flowchart LR
  schema["@tapframe/schema"]
  core["@tapframe/core"] --> schema
  devices["@tapframe/devices"] --> schema
  ae["@tapframe/adapter-expo"] --> core
  af["@tapframe/adapter-flutter"] --> core
  cli["tapframe (CLI)"] --> core
  cli --> ae
  cli --> af
  cli --> devices
  runtime["runtime"] --> core
  runtime --> schema
  player["@tapframe/player"] -. bundles .-> devices
  react["@tapframe/react"] -. wraps .-> player
  shims["@tapframe/shims-react-native"] -. inlines .-> bc["@tapframe/bridge-client"]
  cli -. "build-time copy into assets/" .-> runtime
  cli -. "build-time copy" .-> player
  cli -. "build-time copy" .-> shims
  cli -. "build-time copy" .-> dart["dart/tapframe_shims"]
```

Rules:

- **`schema` has no internal dependencies.** Every package takes contract types from it; nothing is
  redefined elsewhere. Where a bundle can't afford zod (player, client.js, bridge-client), it uses
  hand-written validators **and a unit test proves they agree with the schema**.
- **`bridge-client`** depends only on the `window.__tapframe` global contract (schema types are
  erased at build time).
- **`player` and `runtime` ship with no runtime dependencies** besides what they bundle: the player
  bundles `devices`; the runtime bundles fflate (through `@tapframe/core/zip`) and `zod/mini`
  schemas.
- **The CLI reaches other packages' build output through a build-time copy** into
  `packages/cli/assets/` (`rn-shims/`, `dart-shims/`, `runtime/`, `playground/`, `flutter-fonts/`),
  never through runtime imports. This keeps a later single-binary CLI (not built yet) possible.

## Size budgets

CI fails when a gzipped bundle is over its limit (`pnpm size`):

| Bundle                 | Limit (gzip) |
| ---------------------- | ------------ |
| `player.js`            | 40 KB        |
| `client.js`            | 15 KB        |
| `runtime.js` + `sw.js` | 30 KB        |

## Where to go next

- [How a demo plays](how-a-demo-plays.md): the full session lifecycle.
- [The .tapframe file format](file-format.md).
- [Bridge protocol](bridge-protocol.md).
