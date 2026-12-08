---
title: Troubleshooting
description: Symptoms, causes and fixes for building, previewing, embedding and deploying Tapframe demos, organised by where the problem shows up.
order: 17
---

# Troubleshooting

## Summary

Start from where the problem shows up:

| Where                                        | Go to                                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A `tapframe` command fails (non-zero exit)   | [Building](#building) and [Error codes › CLI](../reference/error-codes.md#cli-exit-codes)      |
| The player shows an error card               | [Playing](#playing) and [Error codes › Player](../reference/error-codes.md#player-error-codes) |
| The demo plays but something inside is wrong | [Inside the demo](#inside-the-demo)                                                            |
| It works locally but not on your site        | [Deployment](#deployment)                                                                      |

Three tools find most problems:

```sh
npx tapframe doctor             # what blocks the build, per dependency
npx tapframe build --verbose    # every step, plus the framework's full output
npx tapframe build --keep-temp  # keep .tapframe/build-<id>/ to inspect what was built
```

And in the browser: open DevTools, select the demo frame in the console's context menu (the
`run.…` or `localhost:4281` frame) and look at its **Console** and **Network** tabs. Shim calls are
logged there as `[tapframe] <module>.<fn>`.

## Building

### `tapframe` isn't found

| Situation                | Fix                                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| Installed in the project | Run it with `npx tapframe …` (or an npm script)                                                 |
| Using the repository     | `cd packages/cli && npm link`, or run `node <repo>/packages/cli/dist/bin.js`                    |
| Flutter project (no npm) | `npx tapframe@beta …` from the project folder, or install it globally: `npm i -g tapframe@beta` |

### "No Expo, React Native or Flutter project" (exit 3)

Run the command in the app's **root** folder, where `package.json` (with `expo`, or with
`react-native` and `react-native-web`) or `pubspec.yaml` is. In a monorepo, that's the app's own
folder, for example `apps/mobile`, not the repository root.

### Expo: Node version (exit 4)

```text
error Expo needs Node ^22.13.0; you have 20.18.0.
```

The range comes from the app's installed `expo`. Switch Node for the build:

```sh
nvm install 22 && nvm use 22      # or: fnm use 22 / volta pin node@22
```

### Expo: missing web packages (exit 4)

```text
error Missing for the web build: react-dom, react-native-web, @expo/metro-runtime.
```

```sh
npx expo install react-dom react-native-web @expo/metro-runtime
```

In a monorepo, install them where the workspace installs dependencies (usually the root), with the
workspace's package manager. `doctor` names the folder and package manager in its note.

### A module blocks the build (exit 1 / 3)

The module has native code and no shim. Options, best first:

1. If the demo can live without it: `"shims": { "<package>": { "mode": "noop" } }` (Expo).
2. Guard the code with the demo flag (`process.env.EXPO_PUBLIC_TAPFRAME === '1'`, Flutter
   `Tapframe.isDemo`).
3. Remove it from the demo build.

See [Shims](shims.md#when-a-module-blocks-the-build).

### Flutter: version too old (exit 4)

Tapframe needs Flutter 3.22+, and several plugin shims need newer (up to 3.44). Flutter **3.50.1**
covers every shim:

```sh
flutter --version
flutter upgrade          # or install 3.50.1 side by side and put its bin/ first on PATH
```

### The framework build failed (exit 5)

The last 40 lines of the framework's output are shown. Run the same build directly to see it all:

```sh
npx expo export --platform web       # Expo
flutter build web --release          # Flutter
```

If those work but Tapframe's build doesn't, run `npx tapframe build --verbose --keep-temp` and
compare `.tapframe/build-<id>/` with your project. A common cause is your own `baseUrl` / base-href
setting: Tapframe builds the app for `/app/` and checks every URL starts with it.

### "invalid-seed" / HAR can't be read (exit 2)

The HAR isn't valid JSON (for example a truncated export). Record it again, with
`tapframe record` or your browser's DevTools (**Save all as HAR with content**).

### The build warns about secrets

Each warning names a file, entry and field (never the value). The value looks like a token, key or
password. Re-record with a test account, or edit the seed, then build again. Warnings don't fail the
build, but **the file is public** once embedded. See [Security](../security.md).

### The `.tapframe` file is large

| Cause                               | Fix                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Flutter's engine (~10–14 MB packed) | Expected for Flutter web; over 10 MB the CLI warns, over 50 MB the player refuses     |
| Large images, videos or fonts       | Compress them; leave unused assets out of the demo build                              |
| A big HAR                           | Record only the screens the demo shows (`tapframe record --hosts` with only your API) |

## Playing

### "This demo can't start." (`same-origin-runtime`)

`runtime-origin` is missing, equals your page's origin, or isn't `http(s)`. Locally use
`http://localhost:4281` (from `tapframe serve-runtime`) and serve your page on another port. In
production use the runtime's own domain: [Deploying](deployment.md#why-the-runtime-needs-its-own-domain).

### "Demo didn't start." (`runtime-timeout`)

The player waited 10 s for the runtime and got nothing:

- Is the runtime running? Open `<runtime-origin>/runtime.html` in a tab.
- Is the URL right, including the port and `https`?
- Locally: is `tapframe serve-runtime` (or `preview`) still running?
- Deployed: is `X-Frame-Options` set on `runtime.html`? It must not be.

### "Couldn't load this demo." (`fetch-failed`)

The player couldn't download `src`. Check the request in the Network tab:

- 404: wrong path (it's relative to the page).
- CORS error: the file is on another origin without `Access-Control-Allow-Origin`.
- Opened from `file://`: serve the page over HTTP (`npx http-server`, `python -m http.server`).

### "This browser can't run the demo here." (`sw-unavailable`)

The browser blocks service workers inside frames: private browsing, a browser setting, or a
runtime not served over HTTPS. The card offers **Open demo in a new tab**, which runs the demo
top-level. Make sure the deployed runtime uses HTTPS.

### "This demo file is damaged." (`integrity`)

A file inside the `.tapframe` doesn't match its hash. Rebuild and upload it again. If it keeps
happening only when deployed, something on the way rewrites the file (some CDNs "optimise" binary
files): serve it untouched, as `application/octet-stream` or `application/zip`.

### "Update the Tapframe player to play this demo." (`unsupported-format`)

The CLI that built the file is newer than the player or runtime playing it. Use the same Tapframe
version for `tapframe`, `@tapframe/player` and the runtime you host.

### Nothing happens on a phone

On phones and small tablets (touch screen, ≤ 600 px wide) the player shows a card with
**Open demo**, which opens a full-screen overlay. `autoplay="visible"` never opens it by itself.
This is by design: see [Embedding the player › Phones and tablets](embedding-the-player.md#phones-and-tablets).

## Inside the demo

### A screen shows no data, or a spinner forever

The app made a request that isn't in your HAR. With `replay-only` it gets a `503`
(`{ "error": "tapframe: response not recorded" }`). In the demo frame's Network tab, find the 503s,
then record those screens again:

```sh
npx tapframe record --hosts api.example.com --append
```

Requests are matched by method, URL (query parameters sorted, cache-busting ones ignored) and, for
POST / PUT / PATCH, the body. If a parameter changes on every call (a timestamp, a nonce), add it to
`seed.ignoreParams`. See [Demo data › How requests are matched](demo-data.md#how-requests-are-matched).

### A request is blocked by the CSP

The demo's CSP only allows origins found in your HAR (replay) and `liveHosts` (live). A request to
any other origin fails before it leaves the browser. Record it, or add the host to `liveHosts` with a
live policy.

### Images or fonts from a CDN don't load

Cross-origin images, fonts and stylesheets go to the network directly. Check the URL works and
that the server allows it to be embedded (no `Cross-Origin-Resource-Policy: same-origin`).

### The app works in `expo start --web` but not in the demo

The demo is a production export served from `/app/` with a service worker in front. Check:

- 503s from unrecorded requests (above).
- Code that reads `window.location.pathname` and expects `/` (it starts with `/app/`; routers
  configured by Expo handle this).
- `Platform.OS` is `web` in a demo, like in `expo start --web`.

### Data from a previous session shows up / doesn't reset

Restart (the ↻ control, or `player.restart()`) starts a **new session** from your seed. Storage,
cookies and IndexedDB are per session. If you see old data, it came from your seed or HAR.

### Flutter: text shows as boxes

Non-Latin text and emoji need Noto fallback fonts, which Flutter fetches from Google at run time,
and the demo's CSP blocks that. Bundle the fonts your app needs as assets.

### Flutter: slow first load

Flutter web needs to load its engine (several MB). Expect 3–4 s on a fast connection. Test on the
connection your visitors have, and use a `poster` so the page looks finished before play.

## Deployment

| Symptom                                                 | Fix                                                                                                                                                                                     |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Works with `serve-runtime`, blank on the real site      | `X-Frame-Options` on `runtime.html`: remove it, set `Content-Security-Policy: frame-ancestors *`                                                                                        |
| `runtime-timeout` only in production                    | Wrong `runtime-origin`, DNS not ready, or a certificate error; open `runtime.html` directly                                                                                             |
| `sw-unavailable` for everyone                           | The runtime isn't on HTTPS, or isn't at the root of its origin                                                                                                                          |
| Old behaviour after updating Tapframe                   | Runtime files cached: use `Cache-Control: no-cache`; redeploy runtime and player together                                                                                               |
| Your site behaves oddly after hosting the runtime on it | The runtime's service worker controls that origin. Move the runtime to its own subdomain and unregister the worker on your site (DevTools › Application › Service workers › Unregister) |

The full setup is in [Deploying to production](deployment.md).

## Still stuck?

Collect this before asking for help:

- `npx tapframe --version`, `node --version`, and `flutter --version` (Flutter apps)
- The full output of the failing command with `--verbose`
- The demo frame's console and the failing requests from the Network tab
- Your `tapframe.config.json` (remove anything private)
