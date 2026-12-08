---
title: How a demo plays
description: Step by step from the play click to the app's first screen, then bridge calls, restart, timeout, stop and cleanup, with every timeout.
order: 11
---

# How a demo plays

This page follows one session from start to end. It combines the player lifecycle, the runtime
session flow and the service worker.

## Sequence

```mermaid
sequenceDiagram
  autonumber
  participant V as Visitor
  participant P as Player (host page)
  participant R as runtime.js (iframe, runtime origin)
  participant W as sw.js
  participant A as App frame (session.js + client.js + app)

  V->>P: click play (or autoplay)
  P->>P: fetch(src) with progress ring, reject > 50 MB
  P->>P: read manifest.json from the zip (only to decide allow="camera")
  P->>R: create iframe runtime.html?v=<playerVersion> (sandbox)
  R->>W: register sw.js (scope /), wait until controlled
  R-->>W: { type: 'claim' } if not controlled (Firefox repeat visit)
  R->>W: { type: 'cleanup' } (sessions > 2 h)
  R->>P: runtime.ready { runtimeVersion }
  P->>R: runtime.load { file (transferred), sessionId, device, platformLook, startPath? }
  R->>R: unzip (zip-bomb limits), validate manifest, sha256 every file
  R->>W: session.files { sessionId, manifest, files (transferred), … }
  W->>W: write app/** + seed/files/** to cache tapframe-<sessionId>, boot.json, net.json, HAR; record session last
  W-->>R: { ok: true }
  R->>P: runtime.loaded { manifest }
  R->>R: location.replace('/app' + startPath + '?__s=' + sessionId)
  A->>W: GET /app/… (navigation carries __s → client id mapped to session)
  W-->>A: index.html with CSP, session.js tag bound to ?s=<sessionId>
  A->>W: GET /__tapframe/session.js?s=…  → window.__tapframe_boot = {…}
  A->>A: client.js installs (storage, bridge, routes, touch, fonts)
  A->>P: app.started { path, appBootMs } (on window load)
  P->>V: poster hidden, 'ready' + 'start' events, session timer starts
```

## Step by step

### 1. Before play

When `<tap-frame>` connects to the page it attaches an open shadow root and renders the stage, the
frame drawing, the screen (status bar, viewport, bottom bar), the poster with a play button and the
controls row. **Nothing is fetched yet.**

Autoplay decides when loading starts:

| `autoplay` | Starts when                                            |
| ---------- | ------------------------------------------------------ |
| `click`    | the visitor presses the play button (default)          |
| `visible`  | 30% of the element is visible (`IntersectionObserver`) |
| `off`      | page code calls `player.start()`                       |

### 2. Load the file

- `src` is resolved against `document.baseURI`. A hosted id (`tf_…`) isn't available yet and fails
  with `unsupported-src`. Only `http:`, `https:` and `blob:` URLs are accepted.
- `runtime-origin` is checked **before anything is fetched**: it must be an http(s) URL and must not
  equal the page's origin (`same-origin-runtime`).
- The file is fetched with a progress ring (total from `Content-Length` when present). Over 50 MB is
  refused (`too-large`), by header or while streaming. The `ArrayBuffer` is kept for restarts.
- The player reads `manifest.json` straight from the zip's central directory (stored, or deflated
  through `DecompressionStream('deflate-raw')`, at most 256 KB). It only needs one thing: whether a
  `camera` shim has `options.webcam === true`, which decides `allow="camera"`. Anything unreadable
  means no camera; the runtime still validates the whole file.

### 3. Create the iframe

Created **now, never earlier**, inside the viewport, and **never moved** afterwards (moving an iframe
reloads it). Rotate, device changes and fullscreen resize it in place.

```html
<iframe
  title="Tapframe demo"
  src="<runtime-origin>/runtime.html?v=<playerVersion>"
  sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
  allow="camera"
></iframe>
```

`allow="camera"` is added only when the manifest enables the webcam option.

Size: width = device width; height = device height − status bar − bottom bar.

### 4. Runtime start (`runtime.js`)

1. Register `/sw.js` with scope `/` and wait until the page is controlled (1.5 s).
2. If not controlled once `navigator.serviceWorker.ready` resolves, post `{ type: 'claim' }` to the
   active worker, which calls `clients.claim()`; wait another 1.5 s for `controllerchange`.
   (Spike 3: without this, every repeat visit fails in Firefox.)
3. Still not controlled → reload once (`?r=1`), then report `runtime.error` `sw-unavailable`.
4. Ask the worker to clean up: delete sessions older than 2 hours, orphan caches, and IndexedDB
   databases of sessions with no open page.
5. Post `runtime.ready { runtimeVersion }` to the parent. It carries no data, so it goes to `*`.

The player waits **10 s** for `runtime.ready` (`runtime-timeout`).

### 5. `runtime.load`

The player posts `runtime.load` with `buffer.slice(0)` **transferred** (the original stays for
restarts), a fresh `sessionId` (32 hex chars from `crypto.getRandomValues`), the device key, its
look, and `startPath` from the `start-path` attribute when set. It then waits **20 s** for
`runtime.loaded`.

`runtime.js` accepts `runtime.load` only from `window.parent`, validates every field, and remembers
the sender's origin: replies with data go only there.

### 6. Unpack and verify

Using the same rules as the CLI (`@tapframe/core/zip`, bundled):

- `manifest.json` must be the first zip entry.
- Zip-bomb limits on declared sizes first, then on actual bytes while inflating.
- Paths must be safe; no duplicates.
- `manifest.json` validated against the bundled `ManifestMini` schema.
- Every file's sha256 must match `hashes.json`, and every hash must have a file.

Failures post `runtime.error` with `integrity`, `unsupported-format` or `too-large`.

### 7. Store the session (`sw.js`)

`runtime.js` sends `session.files` to the worker over a `MessageChannel`, buffers transferred. The
worker:

- accepts it **only from a `/runtime.html` client**, with a valid session id, and **never
  overwrites** an existing session;
- writes `app/**` to cache `tapframe-<sessionId>` under `<origin>/app/<path>` and `seed/files/**`
  under `<origin>/__seed/files/<path>`;
- stores internal data under `<origin>/__seed/<sessionId>/`: `boot.json` (what `session.js` will
  serve), `net.json` (policy, live hosts, ignore params, HAR origins) and `network.har` (not stored
  in `live` mode). These keys are **never routed**, so the app can't fetch them;
- records `{ sessionId, createdAt }` in cache `tapframe-meta` **last**, so a half-written session is
  never served.

### 8. Start the app

`runtime.js` posts `runtime.loaded { manifest }` and calls
`location.replace('/app' + startPath + '?__s=' + sessionId)`. The start path is checked (one leading
`/`, no `//`, no backslashes or control characters), so it can't redirect anywhere but `/app` on the
runtime origin.

The navigation carries `__s`, so the worker maps the new page's `resultingClientId` to the session
and persists the map. Every later request from that page is matched by its `clientId`.

The app's `index.html` comes back with the app CSP, `Referrer-Policy: no-referrer`,
`Cache-Control: no-store`, and its `session.js` tag rewritten to `/__tapframe/session.js?s=<id>`
(WebKit reused one response across frames loading at the same time, which gave two demos on one page
the same boot data; the parameter only makes the URL unique, the session is still picked by client
id).

`session.js` sets:

```js
window.__tapframe_boot = {
  sessionId,
  manifest,
  storage, // seed/storage.json maps
  device,
  platformLook, // informational, from runtime.load
  playerOrigin, // origin that sent runtime.load ('*' if opaque)
  timings: { unzipHashMs, cacheWriteMs }, // first-load breakdown
};
```

Then `client.js` runs (still before any app script) and installs its 10 responsibilities. See
the spec's "Client script" section.

### 9. Running

On the window `load` event client.js sends `app.started { path, appBootMs }`. When the player gets
`runtime.loaded` it updates name, device and status bar from the manifest, hides the poster, dispatches
`ready` and `start`, and starts the **session timer** (`session.maxMinutes`, default 10).

From here, every bridge message is acted out. Example, a purchase:

```mermaid
sequenceDiagram
  participant App as App code
  participant S as purchases shim
  participant C as client.js
  participant P as Player
  App->>S: requestPurchase({ sku })
  S->>C: __tapframe.send('purchase.sheet', { productId, title, price })
  C->>P: postMessage envelope (targetOrigin = playerOrigin)
  P->>P: validate source + origin + payload, draw store sheet
  P-->>C: reply { result: 'purchased' } (replyTo = request id)
  C-->>S: promise resolves
  S-->>App: purchase listeners fire
```

No reply within **60 s** resolves with the timeout value (`cancelled` here).

Network requests from the app:

| Request                                | Answer                                                         |
| -------------------------------------- | -------------------------------------------------------------- |
| `/app/**`                              | Session cache; HTML navigations fall back to `/app/index.html` |
| `/__seed/files/**`                     | Session cache, else 404                                        |
| Cross-origin image, font or stylesheet | Network                                                        |
| Any other cross-origin request         | HAR replay / live / 503 per the network policy                 |

See [Demo data › Network](../guides/demo-data.md#recorded-network-har).

## Restart

```mermaid
sequenceDiagram
  participant P as Player
  participant A as App frame (client.js)
  participant R as runtime.js
  P->>A: system.reset {}
  A->>A: delete this session's IndexedDB (max 1 s)
  A->>R: location.replace('/runtime.html?reset=1')
  R->>P: runtime.ready (acknowledges the reset)
  P->>R: runtime.load with a NEW sessionId (fresh seed)
```

- No `runtime.ready` within **3 s** → the player removes the iframe and creates a new one (never
  moves the old one). In the new-tab fallback there is no iframe, so it fails with
  `runtime-timeout`.
- A `runtime.ready` that arrives **while running** (the runtime page loaded again, e.g. a full reload
  inside the app) is treated the same way: a new session is loaded.
- Every restart gets a new session id, so storage starts again from the seed.

## End of a session

| How                           | What happens                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| Session timer                 | Overlay "Demo ended · Restart", iframe removed, `end` event `{ reason: 'timeout', seconds }`    |
| `player.stop()`               | Iframe removed, poster shown, `end` `{ reason: 'user', seconds }` if it was running             |
| `src` attribute changed       | Same as `stop()`, and the cached file is dropped                                                |
| Element removed from the page | Everything torn down                                                                            |
| Error                         | Error card with the code's message (and Retry / new-tab button where it applies), `error` event |

When the app page goes away (`pagehide`, not persisted), client.js deletes the session's IndexedDB
databases and posts `session.ended` to the worker, which deletes them too (from the sender's own
client id, so a page can only end its own session). Session caches are deleted by the next runtime
start once older than 2 hours.

## New-tab fallback

When the browser blocks service workers in frames, the runtime reports `sw-unavailable` and the
error card offers **"Open demo in a new tab"**. The tab never gets a usable reference to the host
page: it severs `window.opener` before any demo code exists and talks to the player only over a
`MessagePort`. See [Bridge protocol › New-tab fallback](bridge-protocol.md#new-tab-fallback).

## Timeouts at a glance

| Wait                                  | Limit                                      | On expiry                                          |
| ------------------------------------- | ------------------------------------------ | -------------------------------------------------- |
| Service worker control                | 1.5 s, then claim + 1.5 s, then one reload | `sw-unavailable`                                   |
| Player waits for `runtime.ready`      | 10 s                                       | `runtime-timeout`                                  |
| Player waits for `runtime.loaded`     | 20 s                                       | `runtime-timeout`                                  |
| Restart acknowledgement               | 3 s                                        | iframe re-created (new tab: `runtime-timeout`)     |
| Bridge reply                          | 60 s                                       | timeout value (dismissed / cancelled / false / ok) |
| `runtime.js` ↔ worker request         | 30 s (cleanup: 5 s)                        | `sw-unavailable` (cleanup failure ignored)         |
| Tab shell waits for `runtime.connect` | 10 s                                       | opener severed, nothing runs                       |
| IndexedDB cleanup before reset        | 1 s                                        | reset goes ahead                                   |
| Session length                        | `session.maxMinutes` (1–60, default 10)    | "Demo ended" overlay                               |
| Session caches                        | 2 h                                        | deleted on the next runtime start                  |
