---
title: Quick start
description: Install Tapframe from npm, build a demo from your Expo or Flutter app, preview it, and embed it on a web page, in about ten minutes. Also how to try the sample apps and how to work from a clone of the repository.
order: 3
---

# Quick start

## Summary

```sh
# 1. In your app's folder: install the CLI and build a demo
npm install --save-dev tapframe@beta
npx tapframe init
npx tapframe doctor
npx tapframe build                 # → dist/<id>-<version>-<build>.tapframe

# 2. Watch it play
npx tapframe preview --file dist/<file>.tapframe

# 3. In your website: add the player
npm install @tapframe/player@beta  # or @tapframe/react
```

```html
<tap-frame src="/demos/my-app.tapframe" runtime-origin="http://localhost:4281"></tap-frame>
```

The sections below explain each step.

## 1. Prerequisites

| Tool             | Version                                                                                                                                                       | Needed for        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Node.js          | **≥ 20.19**. To build an Expo app, the version your app's installed `expo` asks for (Expo SDK 58 needs **^22.13**)                                            | everything        |
| Flutter SDK      | **3.22 or newer** on your `PATH`. Most plugin shims need newer (see [Flutter apps](guides/flutter-apps.md#flutter-versions-and-shims)); **3.50.1** covers all | Flutter apps only |
| A modern browser | Chrome / Edge, Firefox (Safari not yet tested by the project)                                                                                                 | playing demos     |

Windows, macOS and Linux all work.

## 2. Install the CLI

**Expo / React Native app** (has a `package.json`):

```sh
cd my-app
npm install --save-dev tapframe@beta     # or: pnpm add -D / yarn add -D
npx tapframe --version
```

**Flutter app** (no `package.json`): run it through `npx`, or install it once globally:

```sh
cd my_flutter_app
npx tapframe@beta --version
# or
npm install -g tapframe@beta
tapframe --version
```

The rest of this page writes `npx tapframe …`.

## 3. Prepare your app

```sh
npx tapframe init
```

`init` writes `tapframe.config.json` and adds `.tapframe/` and `dist/*.tapframe` to `.gitignore`.
Options: `--device <key>` (default `pixel-8`), `--look android|ios`, `--force` to replace an existing
config.

**Expo only:** the web build needs three packages:

```sh
npx expo install react-dom react-native-web @expo/metro-runtime
```

Then check your dependencies:

```sh
npx tapframe doctor
```

```text
Expo project: 14 dependencies
  works on web  expo-router
  shimmed       expo-haptics (haptics)
  shimmed       expo-location (location)
  ...
12 work on web, 2 shimmed, 0 blocking. Nothing blocks the web build.
```

Each dependency either **works on web**, is **shimmed** (Tapframe simulates it, see
[Shims](guides/shims.md)), or is **blocking** (native code with no shim). Fix blocking lines first:
the note on each line says how.

## 4. Build

```sh
npx tapframe build
```

The build copies your project to `.tapframe/build-<id>/`, swaps native modules for shims, runs the
framework's web build (`expo export` or `flutter build web`), and packs the result into
`dist/<id>-<version>-<build>.tapframe`. **Your project files are never changed.** An Expo build takes
a minute or two; a Flutter release build a few minutes.

Useful options: `--out <dir>`, `--device <key>`, `--look ios`, `--verbose`, `--keep-temp`. All in the
[CLI reference](guides/cli.md).

## 5. Preview

```sh
npx tapframe preview --file dist/<file>.tapframe
```

This opens `http://localhost:4280/`, a playground with your demo in a phone frame (the runtime runs
on `http://localhost:4281/`). Click play and try the app: Haptics shakes the frame, notifications
slide down as banners, purchases open a store sheet. Stop with **Ctrl+C**.

`npx tapframe preview` without `--file` builds first, then plays the result.

## 6. Add demo data (optional)

A demo starts empty unless you give it data:

- **API responses:** record them once, and they're replayed in every session:

  ```sh
  npx tapframe record --hosts api.example.com
  ```

- **Storage and files:** a `storage.json` snapshot and sample files (photos, documents).

```json
// tapframe.config.json
{
  "seed": {
    "network": "seed/network.har",
    "storage": "seed/storage.json",
    "files": "seed/files"
  }
}
```

**Use test accounts and fake data only:** a `.tapframe` file is public once it's on your site. See
[Demo data](guides/demo-data.md).

## 7. Embed it on a page

Locally, `tapframe serve-runtime` plays the role of the runtime host:

1. Start the runtime (keep it running):

   ```sh
   npx tapframe serve-runtime        # http://localhost:4281
   ```

2. Make a folder with three files:

   ```
   my-site/
   ├── index.html
   ├── player.js        ← from node_modules/@tapframe/player/dist/player.js
   └── my-app.tapframe  ← your built file
   ```

   ```html
   <!doctype html>
   <html lang="en">
     <head>
       <meta charset="utf-8" />
       <meta name="viewport" content="width=device-width, initial-scale=1" />
       <title>My app demo</title>
     </head>
     <body>
       <h1>Try the app</h1>
       <tap-frame
         src="my-app.tapframe"
         runtime-origin="http://localhost:4281"
         device="pixel-8"
         controls="restart,back,rotate,device,fullscreen"
       ></tap-frame>
       <script src="player.js"></script>
     </body>
   </html>
   ```

3. Serve the folder on **any other port**:

   ```sh
   cd my-site
   npx http-server -p 8080           # or: python -m http.server 8080
   ```

4. Open `http://localhost:8080/` and click play.

Three rules:

- **Always set `runtime-origin`.** Its default isn't a live server.
- **The runtime must be a different origin from your page.** The player refuses otherwise
  (`same-origin-runtime`). [Why](guides/deployment.md#why-the-runtime-needs-its-own-domain).
- **Serve the page over HTTP.** Opening `index.html` from disk (`file://`) can't fetch the demo.

Using React or Next.js? See [React and Next.js](guides/react.md). Going live? See
[Deploying to production](guides/deployment.md).

## Try the sample apps first

The repository has two complete sample apps and a page that embeds both, which the project uses for
its final acceptance test:

| Folder                    | What it is                                                                       |
| ------------------------- | -------------------------------------------------------------------------------- |
| `examples/expo-sample`    | "Leaf Log", an Expo app using storage, camera, notifications, share and location |
| `examples/flutter-sample` | "Trail Log", a Flutter app using location, camera, storage and share             |
| `examples/acceptance`     | A plain HTML page with both demos side by side                                   |

```sh
git clone <repository-url> tapframe
cd tapframe
corepack enable && pnpm install && pnpm build
cd examples/expo-sample && npm ci && cd ../..
pnpm --filter @tapframe/acceptance demos    # builds both .tapframe files (needs Flutter 3.50.1)
pnpm --filter @tapframe/acceptance serve    # the page on http://localhost:5173
npx tapframe serve-runtime                  # in a second terminal (or node packages/cli/dist/bin.js serve-runtime)
```

Open `http://localhost:5173/`. Details in `examples/acceptance/README.md`.

## Working from a clone of the repository

To use unreleased changes, or to contribute:

```sh
git clone <repository-url> tapframe
cd tapframe
corepack enable          # provides the pinned pnpm (10.30.3)
pnpm install
pnpm build               # builds every package; the CLI copies the runtime, player and shims into its assets/
cd packages/cli && npm link && cd ../..   # a global `tapframe` pointing at this clone
tapframe --version
```

Without `npm link`, run `node <repo>/packages/cli/dist/bin.js <command>`. After changing CLI code,
run `pnpm build` again. The player is at `packages/player/dist/player.js`.

## Next

- [Embedding the player](guides/embedding-the-player.md): every attribute, event and method.
- [Deploying to production](guides/deployment.md): host the runtime and go live.
- [Troubleshooting](guides/troubleshooting.md): if something didn't work.
