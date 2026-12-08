# tapframe

The `tapframe` command. It builds an Expo / React Native or Flutter app for the web, swaps native
modules for web stand-ins (shims), and packs the result into one `.tapframe` file that the
[`<tap-frame>` player](https://www.npmjs.com/package/@tapframe/player) plays in a phone frame on any
web page.

Pre-1.0 beta: install with the `beta` tag.

```sh
npm install -g tapframe@beta     # or: npx tapframe@beta <command>
```

Requires Node.js 20.19 or newer, plus the app's own toolchain: an Expo app with
`react-dom react-native-web @expo/metro-runtime` installed, or the Flutter SDK (3.22+, 3.41+ for
apps using shimmed plugins; tested with 3.50.1) on `PATH`.

## Commands

Run them in your app's folder.

| Command                  | What it does                                                                                                  | Flags                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `tapframe init`          | Detects the framework, writes `tapframe.config.json`, adds `.tapframe/` and `dist/*.tapframe` to `.gitignore` | `--force`, `--device <key>`, `--look android\|ios`                               |
| `tapframe doctor`        | Lists each dependency as works on web, shimmed, ignored or blocking; exit 1 if anything blocks                | `--json`                                                                         |
| `tapframe build`         | Builds `dist/<id>-<version>-<build>.tapframe`                                                                 | `--out <dir>`, `--device`, `--look`, `--zip-ext`, `--keep-temp`                  |
| `tapframe preview`       | Builds (or takes `--file`) and plays it in a local playground (`:4280`, runtime on `:4281`)                   | `--file <path>`, `--port <n>`, `--no-open`                                       |
| `tapframe record`        | Runs the app's web dev server behind a recording proxy and saves API responses to `seed/network.har`          | `--hosts <list>` (required), `--port` (4290), `--force`, `--append`, `--no-open` |
| `tapframe serve-runtime` | Serves only the runtime origin, to embed a demo on your own local page                                        | `--port` (4281)                                                                  |

Every command accepts `--verbose` and `--help`; `tapframe --version` prints the version.

Exit codes: `0` ok, `1` doctor found blocking items, `2` invalid config or arguments, `3` unsupported
project or module, `4` toolchain missing, `5` framework build failed, `10` unexpected error.

## Embedding a demo locally

```sh
tapframe serve-runtime          # runtime origin on http://localhost:4281
```

```html
<tap-frame src="./my-app.tapframe" runtime-origin="http://localhost:4281"></tap-frame>
<script src="./player.js"></script>
```

Serve that page over HTTP on another port. The runtime must never share the page's origin.

## What's in the package

`dist/` (the binary and a programmatic entry, `import { run } from 'tapframe'`) and `assets/`: the
prebuilt React Native shims, the Dart shim packages for Flutter plugins (vendored plugin code keeps its
`LICENSE` and `NOTICE.md`), the runtime site served by `preview` / `serve-runtime`, the playground page
with `player.js`, and the Roboto fallback font (Apache 2.0, with its licence).

## More

- Configuration, build pipeline, recording and exit codes: spec › **CLI package**.
- Local quick start: the repository's root `README.md`.

MIT licence.
