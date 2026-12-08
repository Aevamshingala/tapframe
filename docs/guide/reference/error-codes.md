---
title: Error codes
description: Every code Tapframe reports. CLI exit codes, the error codes behind them, and the player and runtime error codes, with what each means and how to fix it.
order: 40
---

# Error codes

## Summary

Tapframe reports problems in two places:

| Where                         | What you get                                                                | Section                                   |
| ----------------------------- | --------------------------------------------------------------------------- | ----------------------------------------- |
| The **CLI** (`tapframe …`)    | An exit code (0–5, 10) and an `error … / Fix: …` message on stderr          | [CLI exit codes](#cli-exit-codes)         |
| The **player** in the browser | An error card for the visitor and an `error` event with `{ code, message }` | [Player error codes](#player-error-codes) |

Every CLI error message has the same shape, so it can be read by people and by scripts:

```text
error tapframe.config.json has 2 invalid fields.
  - look: <what is wrong>
  - session.maxMinutes: <what is wrong>
  Fix: Correct the fields listed above in tapframe.config.json, then run the command again.
```

Use `--verbose` to see debug lines and, for exit 10, the stack trace.

## CLI exit codes

| Code   | Name            | Meaning                                                        |
| ------ | --------------- | -------------------------------------------------------------- |
| **0**  | ok              | Success                                                        |
| **1**  | doctor blocking | `tapframe doctor` found a dependency that blocks the web build |
| **2**  | invalid         | Invalid config, seed or arguments                              |
| **3**  | unsupported     | The project or one of its modules isn't supported              |
| **4**  | toolchain       | Node, Expo or Flutter is missing or the wrong version          |
| **5**  | build failed    | The framework's own build (or the dev server) failed           |
| **10** | unexpected      | A bug, or the CLI's own files are missing                      |

Use them in scripts and CI:

```sh
npx tapframe doctor || { echo "Fix the blocking dependencies first"; exit 1; }
npx tapframe build
```

```yaml
# GitHub Actions
- run: npx tapframe doctor
- run: npx tapframe build
- uses: actions/upload-artifact@v4
  with:
    name: demo
    path: dist/*.tapframe
```

### Exit 1: doctor found blocking items

A dependency has native code and no shim. Each blocking line says what to do. See
[Shims › When a module blocks the build](../guides/shims.md#when-a-module-blocks-the-build).

### Exit 2: invalid config, seed or arguments

| Cause                                                          | Fix                                                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `tapframe.config.json` isn't valid JSON, or a field is invalid | The message lists each field; see [Configuration](../guides/configuration.md) |
| `tapframe init` and a config already exists                    | Add `--force` to replace it                                                   |
| A seed file or folder in the config doesn't exist              | Fix the path (relative to the project root)                                   |
| A HAR or storage seed can't be read (`invalid-seed`)           | Re-export the HAR; check `storage.json` is a JSON object                      |
| A seed path leaves the project (`unsafe-path`)                 | Keep seeds inside the project folder                                          |
| Unknown option, missing value, stray argument                  | Run `tapframe <command> --help`                                               |
| `--port` taken (`preview`, `serve-runtime`, `record`)          | Stop the other process or pass another `--port`                               |
| `--file` missing or not a valid `.tapframe` file               | Check the path; rebuild the file                                              |
| `record`: the target HAR already exists                        | Add `--force` (replace) or `--append` (add to it)                             |

### Exit 3: unsupported project or module

| Cause                                                   | Fix                                                                                 |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| No Expo, React Native or Flutter project in this folder | Run the command in the app's root folder (where `package.json` / `pubspec.yaml` is) |
| A bare React Native project without the `expo` package  | Install `expo` in the project (the web build runs `npx expo export`)                |
| A dependency blocks the build                           | See exit 1                                                                          |
| A shim has no prebuilt file                             | Use `"mode": "noop"` for that package, or update tapframe                           |
| `record`: the framework has no dev server command       | Record from a supported framework                                                   |

### Exit 4: toolchain missing

| Message (shortened)                       | Fix                                                               |
| ----------------------------------------- | ----------------------------------------------------------------- |
| `Expo needs Node ^22.13.0; you have 20.x` | Switch Node for the build (nvm, fnm, volta)                       |
| `The project's Expo CLI didn't run`       | Install the project's dependencies (`npm install`)                |
| `Missing for the web build: react-dom, …` | `npx expo install react-dom react-native-web @expo/metro-runtime` |
| Flutter not found / older than 3.22       | Install Flutter 3.22+ and put it on your `PATH`                   |
| A plugin's shim needs a newer Flutter     | Upgrade Flutter (3.50.1 covers every shim)                        |

### Exit 5: framework build failed

The last 40 lines of the framework's output are printed. Run the same build yourself to see it in
full: `npx expo export --platform web` or `flutter build web --release`. Also exit 5:

| Cause                                                           | Fix                                                                                |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| No `index.html` in the web build                                | Check the app builds for web on its own                                            |
| The build's URLs aren't under `/app/`                           | Remove your own `experiments.baseUrl` / base href overrides                        |
| `record`: the dev server didn't answer in 10 minutes, or exited | Start it yourself (`npx expo start --web`, `flutter run -d web-server`) to see why |

### Exit 10: unexpected error

Run again with `--verbose` and report the stack trace. "Reinstall tapframe" in the message means
the CLI's bundled files (runtime, player, shims) are missing: reinstall the package (in the
repository: `pnpm build`).

### Error codes behind the exit codes

The CLI's libraries raise errors with stable codes, which the CLI turns into exit codes. You see the
code only in `--verbose` output or when using `@tapframe/core` directly.

| Code                     | Exit | Raised when                                                          |
| ------------------------ | ---- | -------------------------------------------------------------------- |
| `invalid-config`         | 2    | `tapframe.config.json` fails validation                              |
| `invalid-seed`           | 2    | A seed (HAR, storage) can't be read                                  |
| `unsupported-project`    | 3    | No supported framework, bare RN, missing dev server                  |
| `toolchain-missing`      | 4    | Node / Expo / Flutter checks fail                                    |
| `framework-build-failed` | 5    | `expo export` / `flutter build web` fails                            |
| `invalid-manifest`       | 10   | A `manifest.json` doesn't match the schema (when packing or reading) |
| `unsafe-path`            | 10   | A path with `..`, an absolute path or a path outside the project     |
| `symlink`                | 10   | A link inside a folder being packed                                  |
| `too-large`              | 10   | Over the file size limits                                            |
| `missing-file`           | 10   | A file the pack needs is missing                                     |
| `unsafe-workspace`       | 10   | The temporary build folder isn't safe to use                         |
| `integrity`              | 10   | A hash in `hashes.json` doesn't match                                |
| `unsupported-format`     | 10   | Not a `.tapframe` zip, or an unknown `format` version                |

## Player error codes

Shown as a card inside the player and dispatched as an `error` event:

```js
document.querySelector('tap-frame').addEventListener('error', (e) => {
  const { code, message } = e.detail;
  analytics.track('demo_error', { code }); // your own analytics
});
```

| Code                  | When                                                                           | The visitor sees                                                     | Fix                                                                                           |
| --------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `fetch-failed`        | The `.tapframe` file couldn't be downloaded, or `src` is missing / invalid     | "Couldn't load this demo." + **Retry**                               | Check the URL in the Network tab; add CORS headers if the file is on another origin           |
| `too-large`           | The file is over 50 MB                                                         | "This demo is too large to load."                                    | Reduce the app's assets (Flutter: avoid unused fonts and images)                              |
| `runtime-timeout`     | No `runtime.ready` within 10 s, or no `runtime.loaded` within 20 s             | "Demo didn't start." + **Retry**                                     | Check `runtime-origin` is right and reachable; open `<runtime-origin>/runtime.html`           |
| `sw-unavailable`      | The browser blocks service workers in frames (private mode, policy, not HTTPS) | "This browser can't run the demo here." + **Open demo in a new tab** | Serve the runtime over HTTPS; the visitor can use the new-tab button                          |
| `integrity`           | A file inside the `.tapframe` doesn't match its hash                           | "This demo file is damaged."                                         | Rebuild and re-upload; check nothing rewrites the file (some CDNs compress or alter binaries) |
| `unsupported-format`  | Unknown format version, invalid file, or an unknown runtime error              | "Update the Tapframe player to play this demo."                      | Use the same version for the CLI, player and runtime                                          |
| `unsupported-src`     | `src` is a hosted demo id (`tf_…`)                                             | "Hosted demos aren't available yet."                                 | Use a URL to a `.tapframe` file                                                               |
| `same-origin-runtime` | `runtime-origin` equals the page's origin, or isn't `http(s)`                  | "This demo can't start." (plus a console error for you)              | Host the runtime on its own origin: [Deploying to production](../guides/deployment.md)        |

### Runtime error codes

The runtime reports errors to the player with `runtime.error`; the player shows them with the codes
above:

| Runtime code         | Shown by the player as |
| -------------------- | ---------------------- |
| `sw-unavailable`     | `sw-unavailable`       |
| `integrity`          | `integrity`            |
| `unsupported-format` | `unsupported-format`   |
| any other code       | `unsupported-format`   |

### Inside the demo: network misses

Not an error card, but worth knowing: with `networkPolicy: "replay-only"`, a request that isn't in
your recorded HAR gets a `503` response with
`{ "error": "tapframe: response not recorded" }`. Look for these in the demo frame's console and
Network tab when a screen shows no data, then record that request (see
[Demo data](../guides/demo-data.md#recorded-network-har)).
