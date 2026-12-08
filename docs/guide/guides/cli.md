---
title: CLI reference
description: Every tapframe command and flag, what it prints, the files it writes, and its exit codes.
order: 20
---

# CLI reference

Install the CLI in your app as a dev dependency and run it with `npx`:

```sh
npm install --save-dev tapframe@beta
npx tapframe --help
```

(Flutter projects have no `package.json`: run `npx tapframe@beta <command>`, or install it
globally with `npm install -g tapframe@beta`. From a clone of this repository you can also use
`node packages/cli/dist/bin.js` or `npm link`, see [Quick start](../quick-start.md).)

Every command runs in the **current folder** as the project folder.

```
tapframe <command> [options]

Commands:
  init           Write tapframe.config.json and add the build folders to .gitignore
  doctor         Check which dependencies work on web, are shimmed, or block the build
  build          Build the app into a .tapframe file
  preview        Build (or use --file) and play the demo in a local playground
  serve-runtime  Serve only the runtime, to test a demo on your own local site
  record         Run the app's dev server and record API responses to your HAR
```

A typical session:

```sh
npx tapframe init                       # once
npx tapframe doctor                     # fix anything blocking
npx tapframe record --hosts api.example.com   # optional: record demo data
npx tapframe build                      # → dist/<id>-<version>-<build>.tapframe
npx tapframe preview --file dist/<file>.tapframe
```

## Global options

| Option            | Meaning                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `--help`, `-h`    | Usage for the tool, or for a command (`tapframe build --help`). Exit 0                           |
| `--version`, `-v` | Print the CLI version. Exit 0 (only when it's the only argument)                                 |
| `--verbose`       | More detail: the framework's build output, debug lines, and the stack trace of unexpected errors |

## `tapframe init`

Detects the framework, writes `tapframe.config.json` with defaults, and adds the build folders to
`.gitignore`.

| Flag             | Meaning                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------- |
| `--force`        | Replace an existing `tapframe.config.json` with the defaults                            |
| `--device <key>` | Device preset written to the config (`pixel-8`, `galaxy-s24`, `iphone-16`, `iphone-se`) |
| `--look <look>`  | Platform look written to the config (`android` or `ios`)                                |

What it does:

1. Asks the adapters' detectors in order: **expo, react-native, flutter**. It prints
   `Detected an Expo project.` (or React Native / Flutter). No match → a warning, and the config is
   written anyway.
2. Writes:

   ```json
   {
     "device": "pixel-8",
     "look": "android",
     "startPath": "/"
   }
   ```

   Only the fields a developer usually changes; everything else has a default (see
   [Configuration](configuration.md)).

3. **Never overwrites** an existing config without `--force`: it exits **2** with
   `tapframe.config.json already exists, so it was left as it is.` and touches nothing else.
4. Appends `.tapframe/` and `dist/*.tapframe` to `.gitignore` (creating it if needed), **once**:
   entries already present (as `x`, `/x` or `x/`) aren't added again, existing lines are never
   changed or reordered, and the file's line endings are kept.

## `tapframe doctor`

Runs the adapter's dependency scan and prints each **direct dependency** with its status.

| Flag     | Meaning                                                                                |
| -------- | -------------------------------------------------------------------------------------- |
| `--json` | Print `{ framework, modules, blocking }` on stdout; every other message goes to stderr |

```
Expo project: 18 dependencies
  ignored       expo: framework package
  works on web  expo-router
  shimmed       expo-haptics (haptics)
  blocking      react-native-ble-plx: It has native android/ios code and no shim. Add "shims": { "react-native-ble-plx": { "mode": "noop" } } to tapframe.config.json to replace it with a no-op in the demo, or remove it from the app.
✔ 16 work on web, 1 shimmed, 0 blocking. Nothing blocks the web build.
```

| Status         | Meaning                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| `works on web` | Runs on the web as is                                                                                         |
| `shimmed`      | Replaced by a Tapframe shim (shim id in brackets). Flutter lines also say the Flutter and Dart the shim needs |
| `blocking`     | Native code with no shim; the note says how to fix it                                                         |
| `ignored`      | The framework itself (`react`, `expo`, `flutter` SDK packages…)                                               |

- **Scan only.** Doctor doesn't run the toolchain check and doesn't compare a Flutter shim's minimum
  with your installed SDK; `tapframe build` does both.
- Exit **1** if any dependency is blocking, else **0**. No Expo, React Native or Flutter project in
  the folder → exit **3**.

JSON shape (`ModuleReport` from `@tapframe/core`):

```json
{
  "framework": "flutter",
  "modules": [
    { "name": "flutter", "status": "ignored", "note": "Flutter SDK package" },
    {
      "name": "image_picker",
      "status": "shimmed",
      "shim": "camera",
      "note": "shim needs Flutter 3.41.0 (Dart 3.11.0) or newer"
    },
    { "name": "http", "status": "web" }
  ],
  "blocking": 0
}
```

## `tapframe build`

Builds the project into a `.tapframe` file.

| Flag             | Meaning                                                      |
| ---------------- | ------------------------------------------------------------ |
| `--out <dir>`    | Output folder, relative to the project (default `dist`)      |
| `--device <key>` | Override `device` from the config for this build             |
| `--look <look>`  | Override `look` from the config for this build               |
| `--zip-ext`      | Name the file `.tapframe.zip` instead of `.tapframe`         |
| `--keep-temp`    | Keep the build folder `.tapframe/build-<id>/` for inspection |
| `--verbose`      | Stream the framework's build output                          |

Pipeline:

1. Load and validate the config (unknown keys are warnings; invalid fields stop with exit 2).
2. Detect the framework and check its toolchain (exit 3 / 4).
3. Scan dependencies; any blocking module stops the build (exit 3).
4. Read app info (name, id, version) and check the seed paths.
5. Copy the project to `.tapframe/build-<ULID>/` (Expo: `node_modules` linked, a junction on
   Windows).
6. Run the framework's web build for `/app/` (exit 5 on failure, with its last 40 lines).
7. Inject the client scripts, add seeds and the poster, write the manifest and hashes, clean the
   seeds (SEC-R3), zip.
8. Write `dist/<id>-<version>-<last 8 of buildId>.tapframe`.
9. Delete the build folder (unless `--keep-temp`; a folder that can't be deleted is a warning, not a
   failure).

Output:

```
Building the web app with Expo (this can take a few minutes)…
warning seed/network.har: entry 2 (GET https://api.example.com/me), response body: JWT
✔ Built dist/com.example.app-1.0.0-3m7k2p8r.tapframe (2.4 MB)
```

Warnings you may see:

- One line per **potential secret** in the HAR or storage seed: file, entry, field, method and origin +
  path only. **The value is never printed.**
- `The .tapframe file is 14.5 MB. Files over 10.0 MB load slowly; consider removing large assets.`
- Flutter: a service-worker removal warning if the loader couldn't be patched.

Nothing in your real project changes: every write goes to `.tapframe/build-<id>/` and the output
folder.

## `tapframe preview`

Builds the project (or takes `--file`), then starts two local servers and opens the browser.

| Flag             | Meaning                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `--file <path>`  | Serve this `.tapframe` file instead of building. It is checked like the runtime checks it (exit 2 if missing or invalid) |
| `--port <port>`  | Playground port (default **4280**). The runtime always uses the **next** port                                            |
| `--no-open`      | Don't open the browser                                                                                                   |
| `--device <key>` | Phone to show: `pixel-8`, `galaxy-s24`, `iphone-16`, `iphone-se`. **No rebuild**: it's passed to the player              |
| `--look <look>`  | `android` or `ios`; by default the device's own look                                                                     |

```sh
npx tapframe preview --file dist/<file>.tapframe --device iphone-16
```

The playground also shows every control under the phone, including **Change device**, so you can
switch phones while the demo runs.

| Server         | URL                      | Serves                                                                                                               |
| -------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Playground     | `http://localhost:4280/` | `index.html` (its `runtime-origin` rewritten to the real runtime URL), `player.js`, and the demo at `/demo.tapframe` |
| Runtime origin | `http://localhost:4281/` | `runtime.html`, `runtime.js`, `sw.js`, `__tapframe/…`                                                                |

- A taken port is an error (exit 2) **naming which server it was for**; preview never silently picks
  another port.
- `--port 65535` is refused (no port left for the runtime).
- Stop with Ctrl+C (SIGINT/SIGTERM).

The playground page also has test hooks used by the E2E suites: `?src=<url>`, `?count=N` (extra
players `p1`…), `?sessionMs=<ms>` (short session, local runtime only), and every player event is
logged in `window.__events`.

## `tapframe serve-runtime`

Serves only the runtime files, so you can test a demo on your own local page.

| Flag            | Meaning                 |
| --------------- | ----------------------- |
| `--port <port>` | Port (default **4281**) |

```
✔ Runtime origin: http://localhost:4281
Point your player at it: <tap-frame runtime-origin="http://localhost:4281" src="…">
Press Ctrl+C to stop.
```

## Local server behaviour (`preview` and `serve-runtime`)

- Listen on **loopback only** (127.0.0.1, and ::1 when available). There is no option to expose them
  on the network in Phase 1.
- Answer only `GET` and `HEAD` (others: 405).
- Serve only files inside their own folder (plus the one demo file). Decoded paths that leave the
  folder, contain `..`, backslashes or NUL → 404.
- Every response: `X-Content-Type-Options: nosniff`, `Cache-Control: no-cache` with an ETag
  (304 on a match). Phase 1 runtime URLs carry no version, so longer caching would keep an old
  runtime after a CLI update.
- `runtime.html` gets `Content-Security-Policy: frame-ancestors *` (any page may frame it) and never
  `X-Frame-Options`. The page also carries its own meta CSP.
- Missing CLI asset files (e.g. the repo wasn't built) → exit 10 with "Reinstall tapframe (in the
  repo: pnpm build)".

## `tapframe record`

Runs your app's normal web dev server behind a local recording proxy, lets you click through the
app in your browser, and saves the API responses it receives to your HAR (`seed.network`, default
`seed/network.har`).

```sh
npx tapframe record --hosts api.example.com
npx tapframe record --hosts "api.example.com, https://auth.example.com" --append
```

| Option           | Meaning                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `--hosts <list>` | **Required.** Hosts to record: `host`, `host:port` or `http(s)://origin`, comma- or space-separated. No wildcards. Only these are recorded |
| `--port <n>`     | Port of the recording proxy (default `4290`)                                                                                               |
| `--force`        | Replace an existing HAR                                                                                                                    |
| `--append`       | Add to an existing HAR (after its entries)                                                                                                 |
| `--no-open`      | Don't open the browser                                                                                                                     |

What happens:

1. The CLI checks the config and that the target HAR is inside the project. If it already exists,
   you need `--force` or `--append` (exit 2 otherwise).
2. It starts the dev server on a free `127.0.0.1` port (Expo: `npx expo start --web`; Flutter:
   `flutter run -d web-server`) and a proxy on `http://127.0.0.1:4290` in front of it, then opens
   the browser at the proxy.
3. You use the app. A small recorder script added to each page reports every response from a
   listed host, as the browser received it. Your app talks to the real API directly: no
   certificates, no man-in-the-middle.
4. Stop with **Ctrl+C** or `q` + **Enter**. The responses are compacted, cleaned of secrets (the
   same rules as `build`) and written to the HAR. Nothing recorded → nothing written.

Skipped, with a warning: opaque (no-CORS) responses, bodies over 10 MB, failed requests, and request
bodies replay can't match (multipart, streams). Limits: 5,000 responses, 100 MB. If the dev server
doesn't answer within 10 minutes or exits early: exit 5 with its last 40 lines.

**Record with a test account.** The HAR ships inside the public `.tapframe` file. See
[Demo data › Recorded network](demo-data.md#recorded-network-har) for how replay uses it.

## `tapframe publish`, `tapframe login`

Not available. Publish a demo by uploading its `.tapframe` file to your own site (see
[Deploying to production](deployment.md)).

## Argument checks

The CLI checks arguments itself so every mistake has a clear message and exit 2:

- Unknown option: `--foo: unknown option for tapframe build.` + `Run tapframe build --help to see its options.`
- Stray positional: `extra: tapframe build doesn't take this argument.`
- Missing value: `--out: needs a value.`
- Value on a switch: `--force: is a switch and doesn't take a value.`
- Bad device / look / port values name the allowed ones.
- `--flag=value` works for string options; `--no-<flag>` works for boolean options.
- No command: usage text plus `No command given.`; unknown command: `'foo' isn't a tapframe command.`

## Output conventions

- Results go to **stdout**; warnings, errors and debug lines go to **stderr**.
- Every error prints `error <message>`, one `  - <detail>` line per problem (for example each invalid
  config field), and `  Fix: <what to do>`.
- Colour only on a TTY; `NO_COLOR` turns it off, `FORCE_COLOR` (not `0`) turns it on, `TERM=dumb`
  off.
- The spinner animates only on an interactive terminal outside CI (`CI` unset); otherwise plain lines.

## Exit codes

| Code | Meaning                                                    | Examples                                                                                                                                                                       |
| ---- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0    | Success                                                    |                                                                                                                                                                                |
| 1    | Doctor found blocking items                                | `tapframe doctor` with a native module and no shim                                                                                                                             |
| 2    | Invalid config or arguments                                | bad JSON, invalid field, unknown flag, existing config without `--force`, missing seed file, taken port, invalid `--file`, unreadable HAR (`invalid-seed`)                     |
| 3    | Unsupported project or module                              | no Expo/RN/Flutter project, blocking dependency, bare RN without `expo`, no prebuilt shim                                                                                      |
| 4    | Framework toolchain missing                                | wrong Node for Expo, Expo CLI fails, missing `react-dom`/`react-native-web`/`@expo/metro-runtime`, no Flutter, Flutter < 3.22, Flutter too old for a shim or an essential flag |
| 5    | Framework build failed (last 40 lines of its output shown) | `expo export` or `flutter build web` failed, no `index.html`, URLs not under `/app/`                                                                                           |
| 10   | Unexpected error (stack with `--verbose`)                  | a bug, missing CLI assets                                                                                                                                                      |

See [Troubleshooting](troubleshooting.md) for fixes and [Error codes](../reference/error-codes.md)
for the full mapping.
