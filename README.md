# Tapframe

Tapframe turns a mobile app into a live demo that plays inside a phone frame on any web page. The
`tapframe` CLI builds an Expo / React Native or Flutter app for the web, replaces native modules with
web stand-ins ("shims"), and packs the result into one `.tapframe` file. The `<tap-frame>` web component
plays that file in a sandboxed iframe on a separate runtime origin, and acts out what the app asks of
the phone (haptics, notifications, share sheets, purchases, biometrics, camera, …) as system UI around
it.

Status: **Phase 1, pre-1.0 beta.** Everything runs locally; there is no hosted service yet. The full
design is in [`Tapframe — Build Spec (for the IDE).md`](<./Tapframe — Build Spec (for the IDE).md>).

## Packages

| Folder                                                       | npm name                            | What it is                                                       |
| ------------------------------------------------------------ | ----------------------------------- | ---------------------------------------------------------------- |
| [`packages/cli`](packages/cli)                               | `tapframe`                          | The `tapframe` command (init, doctor, build, preview, record, …) |
| [`packages/player`](packages/player)                         | `@tapframe/player`                  | The `<tap-frame>` web component (ESM + standalone `player.js`)   |
| [`packages/react`](packages/react)                           | `@tapframe/react`                   | React / Next.js wrapper for the player                           |
| [`packages/core`](packages/core)                             | `@tapframe/core`                    | Pack / unpack `.tapframe` files, config, build workspace         |
| [`packages/schema`](packages/schema)                         | `@tapframe/schema`                  | zod schemas and types: manifest, config, bridge messages         |
| [`packages/devices`](packages/devices)                       | `@tapframe/devices`                 | Device presets and SVG phone frames                              |
| [`packages/adapter-expo`](packages/adapter-expo)             | `@tapframe/adapter-expo`            | Expo / React Native adapter used by the CLI                      |
| [`packages/adapter-flutter`](packages/adapter-flutter)       | `@tapframe/adapter-flutter`         | Flutter adapter used by the CLI                                  |
| [`packages/runtime`](packages/runtime)                       | internal (not published)            | The runtime origin site; shipped inside the CLI                  |
| [`packages/shims-react-native`](packages/shims-react-native) | internal (not published)            | Web stand-ins for React Native modules; shipped inside the CLI   |
| [`packages/bridge-client`](packages/bridge-client)           | internal (not published)            | Tiny bridge library the shims use; bundled into the shims        |
| [`dart/tapframe_shims`](dart/tapframe_shims)                 | internal (shipped in the CLI)       | Dart stand-ins for Flutter plugins                               |
| [`dart/tapframe_flutter`](dart/tapframe_flutter)             | `tapframe_flutter` (pub.dev, later) | Optional in-app package (`Tapframe.isDemo`)                      |

## Local quick start

This is the whole path on a clean machine: build the tools, build an app into a `.tapframe` file,
watch it in the preview, then embed it on your own HTML page.

### 1. Prerequisites

- **Node.js 20.19 or newer** (`node --version`).
- **pnpm 10.30.3** through Corepack, which ships with Node:

  ```sh
  corepack enable
  corepack prepare pnpm@10.30.3 --activate
  ```

- **Git**.
- An app to build, either:
  - an **Expo** (or React Native with Expo modules) app with its dependencies installed and the web
    packages added: `npx expo install react-dom react-native-web @expo/metro-runtime`; or
  - a **Flutter** app and the **Flutter SDK** on your `PATH` (3.22 or newer; apps using shimmed
    plugins need 3.41 or newer; tested with **3.50.1**).

You can try the sample apps first: `examples/expo-sample` (run `npm ci` in it once) and
`examples/flutter-sample`. `examples/acceptance` builds both and embeds them on one plain HTML page
(`pnpm --filter @tapframe/acceptance e2e`; see its README).

### 2. Build Tapframe and link the CLI

```sh
git clone <this repository> tapframe
cd tapframe
pnpm install
pnpm build
cd packages/cli
npm link            # puts `tapframe` on your PATH
tapframe --version
```

No global link? Run the binary by path instead: `node <tapframe>/packages/cli/dist/bin.js <command>`.
To undo the link later: `npm unlink -g tapframe`.

### 3. Build your app

From your app's folder:

```sh
tapframe init      # writes tapframe.config.json, adds .tapframe/ and dist/*.tapframe to .gitignore
tapframe doctor    # lists each native dependency: works on web, shimmed, or blocking
tapframe build     # writes dist/<id>-<version>-<build>.tapframe and prints its size
```

- `init` flags: `--device <key>` (default `pixel-8`), `--look android|ios`, `--force` to replace an
  existing config.
- `doctor` exits 1 when something blocks the build; `--json` prints a machine-readable report.
- `build` flags: `--out <dir>`, `--device`, `--look`, `--zip-ext` (name it `.tapframe.zip`),
  `--keep-temp` (keep `.tapframe/build-*` to inspect), `--verbose`. An Expo build takes a minute or
  two; a Flutter release build takes several minutes.

Edit `tapframe.config.json` to seed storage, sample files and recorded network responses, set shim
options, exclude routes, or add a poster (spec › CLI package › tapframe.config.json).

### 4. Preview it

```sh
tapframe preview                                  # builds, then opens the playground
tapframe preview --file dist/<name>.tapframe      # plays an existing file, no build
```

The playground is on `http://localhost:4280` and the runtime origin on `http://localhost:4281`.
`--port <n>` moves the playground to `n` and the runtime to `n + 1`; `--no-open` skips opening the
browser. Stop with Ctrl+C.

### 5. Embed it on your own page

The player needs two things: `player.js` on your page, and a runtime origin that is **not** your
page's origin. Locally, `tapframe serve-runtime` is that origin.

1. In one terminal, start the runtime origin (default port 4281; `--port` to change it):

   ```sh
   tapframe serve-runtime
   ```

2. Make a folder for your test site with `index.html`, a copy of
   `packages/player/dist/player.js`, and your `.tapframe` file:

   ```html
   <!doctype html>
   <html lang="en">
     <head>
       <meta charset="utf-8" />
       <title>My demo</title>
     </head>
     <body>
       <tap-frame src="./my-app.tapframe" runtime-origin="http://localhost:4281"></tap-frame>
       <script src="./player.js"></script>
     </body>
   </html>
   ```

3. Serve that folder over HTTP on another port (not 4281), for example `npx serve -l 8080` or
   `python -m http.server 8080`, and open `http://localhost:8080`. Click play.

Opening the HTML file straight from disk (`file://`) doesn't work: the player fetches the demo file.
Player attributes (`device`, `autoplay`, `controls`, `theme`, `start-path`, …), its JavaScript API and
events are listed in [`packages/player`](packages/player#readme). For React and Next.js use
[`@tapframe/react`](packages/react#readme).

### 6. Record network responses (optional)

Demos replay recorded API responses instead of calling your servers. To record them, run the app's
own web dev server behind a recording proxy:

```sh
tapframe record --hosts api.example.com
```

Open the printed proxy URL (`http://127.0.0.1:4290` by default), use the app, then stop with Ctrl+C
or `q` + Enter. The responses from the listed hosts go to `seed/network.har` (or `seed.network` in
your config), with credentials removed and possible secrets reported. Flags: `--hosts` (required;
comma-separated hosts, `host:port` or `https://origin`), `--port` (default 4290), `--force` to
replace an existing recording, `--append` to add to it, `--no-open`. Point `seed.network` at the
file and rebuild.

## Exit codes

`0` success · `1` doctor found blocking items · `2` invalid config or arguments · `3` unsupported
project or module · `4` framework toolchain missing · `5` framework build failed · `10` unexpected
error (add `--verbose` for the stack).

## Working on Tapframe

```sh
pnpm build          # turbo: every package
pnpm test           # unit tests (Vitest)
pnpm lint && pnpm typecheck && pnpm format:check
pnpm --filter @tapframe/player e2e   # Playwright suites live per package (player, runtime, cli)
```

Project docs: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/ROADMAP.md`](docs/ROADMAP.md),
[`docs/DECISIONS.md`](docs/DECISIONS.md), [`docs/SECURITY.md`](docs/SECURITY.md).

## Publishing (maintainers)

The public packages share one version and publish with **pnpm** (it rewrites `workspace:*`
dependencies to real versions; `npm publish` would not):

```sh
pnpm install && pnpm build && pnpm test
pnpm -r publish --dry-run --no-git-checks      # check the tarballs first
pnpm -r publish --access public --tag beta
```

Each public package already sets `publishConfig: { access: "public", tag: "beta" }`. Private
packages (`runtime`, `shims-react-native`, `bridge-client`, `playground`) are skipped.

## Licence

[MIT](LICENSE). Bundled third-party code keeps its own licence: the Roboto and Inter fonts (SIL OFL /
Apache 2.0, with their licence files) and the vendored Flutter plugin code in the Dart shims (each with
its `LICENSE` and `NOTICE.md`).
