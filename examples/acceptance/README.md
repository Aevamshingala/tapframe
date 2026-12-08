# Acceptance page (Phase 1)

A plain local HTML page (`index.html`) with two `<tap-frame>` players, side by side:

| Player     | Demo file                      | Built from                                     | Frame                          |
| ---------- | ------------------------------ | ---------------------------------------------- | ------------------------------ |
| `#expo`    | `dist/expo-sample.tapframe`    | [`examples/expo-sample`](../expo-sample)       | `iphone-16`, silver, iOS look  |
| `#flutter` | `dist/flutter-sample.tapframe` | [`examples/flutter-sample`](../flutter-sample) | `pixel-8`, black, Android look |

Both use `runtime-origin="http://localhost:4281"`, served by `tapframe serve-runtime`. The page loads
the player from `dist/player.js`, a copy of `packages/player/dist/player.js`. Everything in `dist/` is
generated (and git-ignored).

## See it on your machine

You need Node 20.19 or newer, pnpm 10, and **Flutter 3.50.1** on your PATH (`flutter --version`).
All commands start at the repo root.

1. Install and build the monorepo, then put the `tapframe` command on your PATH:

   ```sh
   pnpm install
   pnpm build
   cd packages/cli
   npm link
   cd ../..
   tapframe --version
   ```

   (Without `npm link`, use `node packages/cli/dist/bin.js` wherever these steps say `tapframe`.)

2. Install the Expo sample's dependencies (the Flutter sample needs nothing: `tapframe build` runs
   `flutter pub get`):

   ```sh
   cd examples/expo-sample
   npm ci
   cd ../..
   ```

3. Build both demos and copy the player into `examples/acceptance/dist/` (5 to 15 minutes on a cold
   machine, mostly `expo export` and `flutter build web`):

   ```sh
   node examples/acceptance/build.mjs
   ```

   That's the same as running `tapframe build` in each sample folder and copying the
   `.tapframe` file from its `dist/` to `examples/acceptance/dist/expo-sample.tapframe` and
   `examples/acceptance/dist/flutter-sample.tapframe`. Expect one warning for the Flutter file (about
   14 MB, mostly the Flutter engine).

4. In one terminal, start the runtime origin:

   ```sh
   tapframe serve-runtime
   ```

5. In a second terminal, serve the page (any static server works; this one needs nothing installed):

   ```sh
   node examples/acceptance/serve.mjs
   ```

6. Open <http://localhost:5173/> and click each phone. A yellow notice on the page tells you if the
   player, a demo file or the runtime is missing.

Things to try. **Leaf Log** (Expo): open a plant, then _Water now_ (the phone shakes for the haptic
and the date is stored), _Take photo_ (shutter flash, the sample photo), _Remind me_ (a notification
banner 2 s later), _Share_ (the share sheet); _Add a plant_ and _Tag where it lives_ (the location icon
in the status bar, the configured demo position). **Trail Log** (Flutter): _New spot_, _Use my
location_, _Take photo_, _Save spot_; the share button on a spot. In both, the text at the top comes
from the recorded HAR (`demo/network.har`), and _Restart demo_ puts the seeded data back.

## Automated check

`acceptance.spec.ts` does the same in Chromium, Firefox and WebKit: it builds both samples
(`build.mjs`), serves the page and `tapframe serve-runtime`, plays both demos and checks every shim
the samples use (camera, storage, haptics, notifications, share, location, network replay).

```sh
pnpm --filter @tapframe/acceptance exec playwright install chromium firefox webkit   # once
pnpm --filter @tapframe/acceptance e2e
# reuse the demo files already in dist/ (PowerShell: $env:TAPFRAME_ACCEPTANCE_SKIP_BUILD='1'):
TAPFRAME_ACCEPTANCE_SKIP_BUILD=1 pnpm --filter @tapframe/acceptance e2e
```

It uses ports 5173 and 4281, so stop your own `serve.mjs` and `tapframe serve-runtime` first.
