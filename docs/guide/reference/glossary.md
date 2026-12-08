---
title: Glossary
description: The terms used across Tapframe's documentation, CLI output and code, in one place.
order: 41
---

# Glossary

| Term                         | Meaning                                                                                                                                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`.tapframe` file**         | One zip file holding a built web version of your app, its manifest, hashes and seed data. Built by `tapframe build`, played by the player. See [File format](../concepts/file-format.md)            |
| **Adapter**                  | The part of the CLI that knows one framework: `adapter-expo` (Expo and React Native) and `adapter-flutter`. It detects the project, checks the toolchain, scans dependencies and runs the web build |
| **Bridge**                   | The `postMessage` protocol between the demo app (shims, client script), the runtime and the player. See [Bridge protocol](../concepts/bridge-protocol.md)                                           |
| **Blocking (module)**        | A dependency with native code and no shim. `doctor` lists it; `build` stops on it                                                                                                                   |
| **Client script**            | `client.js`, injected into every demo page by the runtime. Keeps storage in memory, converts mouse to touch, reports routes, replaces `navigator.vibrate`                                           |
| **Controls**                 | The player's buttons under the frame: `restart`, `back`, `rotate`, `device`, `fullscreen`                                                                                                           |
| **Device preset**            | A phone the player can draw: `pixel-8`, `galaxy-s24`, `iphone-16`, `iphone-se`, or `none` for no frame                                                                                              |
| **Doctor**                   | `tapframe doctor`: lists each dependency as works on web, shimmed or blocking                                                                                                                       |
| **Excluded route**           | A path in `exclude` that the demo refuses to open ("Not available in this demo")                                                                                                                    |
| **HAR**                      | HTTP Archive: a JSON file of recorded requests and responses. Tapframe replays it so the demo works without your servers                                                                            |
| **`hashes.json`**            | The SHA-256 of every file in a `.tapframe`; the runtime refuses a file that doesn't match                                                                                                           |
| **Live hosts**               | `seed.liveHosts`: hosts a demo may reach on the real network, with policy `live` or `replay-then-live`                                                                                              |
| **Look (platform look)**     | `android` or `ios`: status bar, navigation bar, fonts and system sheets drawn in that style                                                                                                         |
| **Manifest**                 | `manifest.json`, the first file in a `.tapframe`: app name, id, version, device, look, shims, seeds, start path                                                                                     |
| **Mobile overlay**           | On phones and small tablets, the full-screen view a demo opens in from the **Open demo** button                                                                                                     |
| **Network policy**           | `replay-only` (default), `replay-then-live` or `live`: how the demo answers cross-origin requests                                                                                                   |
| **`noop` shim**              | A generic stand-in for any Expo / RN module: every function does nothing. Enabled with `"mode": "noop"`                                                                                             |
| **Player**                   | The `<tap-frame>` web component (`@tapframe/player`): draws the phone, loads the file, runs the runtime iframe and acts out what the app asks for                                                   |
| **Playground**               | The local page `tapframe preview` opens on port 4280, with a player showing your demo                                                                                                               |
| **Poster**                   | The image shown in the frame before play (`poster` in the config or attribute)                                                                                                                      |
| **Recording**                | `tapframe record`: runs your app's dev server behind a local proxy and saves API responses from `--hosts` to your HAR                                                                               |
| **Replay**                   | Answering a demo's request from the HAR instead of the network                                                                                                                                      |
| **Runtime**                  | The static site (`runtime.html`, `runtime.js`, `sw.js`, `__tapframe/`) that runs demos inside the player's iframe                                                                                   |
| **Runtime origin**           | Where the runtime is served from, set with `runtime-origin`. Must be a different origin from the page: `http://localhost:4281` locally, your own subdomain in production                            |
| **Seed**                     | Data a demo starts with: storage snapshot, sample files, recorded network                                                                                                                           |
| **Service worker (`sw.js`)** | The runtime's worker: serves the app from Cache Storage, replays the HAR, sets the demo's CSP                                                                                                       |
| **Session**                  | One run of a demo, with its own id, storage and timer. Restart starts a new session from the seed                                                                                                   |
| **Shim**                     | A drop-in replacement for a native module with the same API, which simulates the feature in the browser. See [Shims](../guides/shims.md)                                                            |
| **Shim id**                  | The name of a shim's behaviour (`camera`, `haptics`, `purchases`…), shared by Expo and Flutter                                                                                                      |
| **Start path**               | The route a demo opens on (`startPath` / `start-path`)                                                                                                                                              |
| **Status bar / bottom bar**  | The phone's top bar (clock, signal, battery, icons) and navigation bar, drawn by the player                                                                                                         |
| **Touch emulation**          | The client script turning mouse drags into touch events, so swipes and scrolls work with a mouse                                                                                                    |
| **Workspace (build)**        | The temporary copy of your project at `<project>/.tapframe/build-<id>/` where builds run                                                                                                            |
| **Workspace (monorepo)**     | An npm, yarn, bun or pnpm workspace. Expo apps inside one are supported                                                                                                                             |
