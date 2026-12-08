---
title: Introduction
description: What Tapframe is, the problem it solves, the packages you install and what is out of scope.
order: 1
---

# Introduction

## The goal

A developer runs **one command** on their Expo or Flutter project and gets **one `.tapframe`
file**. Any website then shows that app **live inside a phone frame** with one `<script>` tag and one
`<tap-frame>` tag:

```html
<script src="player.js"></script>
<tap-frame src="my-app.tapframe" runtime-origin="http://localhost:4281"></tap-frame>
```

The visitor clicks play and uses the real app: taps, scrolls, navigation, storage, network calls.
Native features that a browser can't do (camera, haptics, in-app purchases, biometrics,
notifications…) are replaced by **shims** that behave like the real thing and are acted out by the
player as phone-style system UI (sheets, banners, a shaking frame).

Everything runs in the visitor's browser. There are no app servers, no emulators and no video
streaming.

## How it works in one paragraph

At build time, the `tapframe` CLI copies the project to a temporary folder, swaps native modules
for shims, runs the framework's own **web build** (`expo export` or `flutter build web`) for the
path `/app/`, injects a small client script, and zips the result with a manifest, demo data and
hashes into a `.tapframe` file. At run time, the `<tap-frame>` player on the host page downloads the
file and hands it to a sandboxed iframe on a **separate runtime origin**. There, a service worker
unpacks it into Cache Storage and serves it as if it were a website, replays recorded network
responses, and the client script connects the app to the player over `postMessage`. The host page
never runs app code, and the app never touches the host page.

See [Architecture](concepts/architecture.md) for the full picture.

## Who uses what

| Person                   | Uses                                                                      |
| ------------------------ | ------------------------------------------------------------------------- |
| **App developer**        | The `tapframe` CLI on their project: `init`, `doctor`, `build`, `preview` |
| **Website owner**        | The player (`player.js` + `<tap-frame>`) and a runtime origin             |
| **Visitor**              | Just their browser                                                        |
| **Tapframe contributor** | This monorepo: packages, adapters, shims, runtime, player, tests          |

## What you get

| Package            | Install                       | What it does                                                                 |
| ------------------ | ----------------------------- | ---------------------------------------------------------------------------- |
| `tapframe`         | `npm i -D tapframe@beta`      | The CLI: `init`, `doctor`, `build`, `preview`, `record`, `serve-runtime`     |
| `@tapframe/player` | `npm i @tapframe/player@beta` | The `<tap-frame>` web component, with phone frames, touch input and controls |
| `@tapframe/react`  | `npm i @tapframe/react@beta`  | A React / Next.js component around the player                                |
| The runtime        | static files you host         | Runs demos on its own origin (`tapframe serve-runtime` locally)              |

Supported apps: **Expo / React Native** (including monorepos) and **Flutter**, with shims for
camera, location, notifications, purchases, sign-in, share, haptics, storage, files, biometrics and
sensors (see [Shims](guides/shims.md)).

Not available yet: a hosted service (dashboard, `tapframe publish` / `login`, hosted demo ids,
analytics), standalone CLI binaries, Homebrew / Scoop / pub.dev packages, and a WordPress plugin.
You host demos yourself, as described in [Deploying to production](guides/deployment.md).

## Out of scope entirely

Never built unless the spec changes:

- Streaming, cloud phones, emulators, redroid, WebRTC, Mac hosts
- Native Android XML-view apps or Swift / UIKit apps
- Converting `.apk` or `.ipa` files
- Server-side rendering of apps; any server that runs app code
- `Platform.OS` patching in React Native (parked)
- Compose Multiplatform and Unity adapters

## The main ideas

| Idea                             | Why it matters                                                                                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Web build, not emulation**     | Expo and Flutter can already compile to the web. Tapframe uses that output, so a demo is as fast as a website and costs nothing to serve.      |
| **One file**                     | The `.tapframe` zip holds the app, its demo data and integrity hashes. It can be hosted on any static server or CDN.                           |
| **Separate runtime origin**      | The app runs in a sandboxed iframe on an origin that is never the host page's, so it can't read the host's cookies, DOM or storage.            |
| **Service worker as server**     | The worker serves the unpacked app from Cache Storage, gives each demo its own session, and replays recorded network responses.                |
| **Shims, not stubs**             | Each shim keeps the native module's exact API, never throws, and asks the player to act the feature out, so the app's own code runs unchanged. |
| **Demo data in the file**        | A storage snapshot, sample files and a recorded HAR make every session start from the same state, without touching real APIs.                  |
| **Never touch the real project** | Every build happens in a temporary copy inside `<project>/.tapframe/`.                                                                         |

## Rules the project follows

These come from the spec and apply to every change (see the spec's rules section):

1. Work one milestone (and one task) at a time; a task starts only after the previous one passes
   its acceptance check.
2. Anything not in the spec: stop and ask. No invented features, settings or packages.
3. Every new dependency needs a reason. The player and runtime prefer zero dependencies.
4. Every package has tests; a task is done only when `pnpm test` and `pnpm typecheck` pass.
5. A shared contract (manifest, bridge messages, file layout) changes only together with the spec
   and the zod schemas.
6. Never touch the developer's real project files.
7. Player ≤ 40 KB gzipped, client script ≤ 15 KB gzipped (CI enforces both, plus runtime + worker
   ≤ 30 KB).
8. User-facing messages are plain English with a fix suggestion.
9. Names are used exactly as in the spec.

## Next

- [Project status](project-status.md) to see what is built today.
- [Quick start](quick-start.md) to run it.
