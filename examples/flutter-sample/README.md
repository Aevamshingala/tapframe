# Trail Log (Flutter sample)

A small Flutter app for saving the spots you like on your walks, used for Tapframe's Phase 1
acceptance check (see `examples/acceptance`). It's a standalone Flutter project with exact versions
and a committed `pubspec.lock`, and it needs **Flutter 3.50.1** on your PATH (the `image_picker` shim
needs Flutter 3.41 or newer). It has no Tapframe dependency: `tapframe build` swaps each plugin for
its demo shim.

| Screen | What it does                                                         | Plugin (Tapframe shim)                           |
| ------ | -------------------------------------------------------------------- | ------------------------------------------------ |
| `/`    | Trail conditions from `https://api.sample.test/v1/trails/conditions` | `package:http`, answered from `demo/network.har` |
| `/`    | Your saved spots                                                     | `shared_preferences` (storage)                   |
| `/`    | Share a spot                                                         | `share_plus` (share)                             |
| `/new` | Use my location                                                      | `geolocator` (location)                          |
| `/new` | Take photo: shows the photo and its size                             | `image_picker` camera (camera)                   |
| `/new` | Save spot                                                            | `shared_preferences`                             |

`demo/storage.json` seeds two spots. `tapframe.config.json` picks the `pixel-8` frame with the Android
look and sets the demo position for `geolocator` (`shims.geolocator.options.coords`). Routes use the
path URL strategy. `api.sample.test` is a made-up host: the demo never calls it, the runtime replays
the HAR.

Semantics are always on (`ensureSemantics()`) and widgets carry `Semantics(identifier:)`, so the
acceptance test can find them in the DOM; a real app doesn't need either.

## Build and preview

```sh
flutter --version                        # Flutter 3.50.1
tapframe doctor                          # 4 shimmed, 0 blocking
tapframe build                           # runs flutter pub get, writes dist/<name>-<version>-<hash>.tapframe
tapframe preview --file dist/<file>.tapframe
```

`tapframe` is the CLI from this repo (`pnpm build`, then `npm link` in `packages/cli`); without linking,
use `node ../../packages/cli/dist/bin.js` instead. `flutter analyze` is clean.
