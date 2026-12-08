# Leaf Log (Expo sample)

A small plant-care app built with Expo and expo-router, used for Tapframe's Phase 1 acceptance check
(see `examples/acceptance`). It's a standalone npm project with exact versions and a committed
`package-lock.json`, on the same Expo SDK as `fixtures/expo-basic`. It isn't a pnpm workspace package:
Tapframe builds it like any user's app.

| Screen        | What it does                                                | Native module (Tapframe shim)                         |
| ------------- | ----------------------------------------------------------- | ----------------------------------------------------- |
| `/`           | Tip of the day from `https://api.sample.test/v1/tips/today` | `fetch`, answered from `demo/network.har`             |
| `/`           | Your plants, with when each was last watered                | `@react-native-async-storage/async-storage` (storage) |
| `/plant/[id]` | Water now: success haptic, saves today's date               | `expo-haptics` (haptics), AsyncStorage                |
| `/plant/[id]` | Take photo: shows the photo and its size                    | `expo-image-picker` `launchCameraAsync` (camera)      |
| `/plant/[id]` | Remind me: a reminder notification 2 s later                | `expo-notifications` (notifications)                  |
| `/plant/[id]` | Share: the plant's link                                     | `expo-sharing` (share)                                |
| `/add`        | Add a plant, optionally tagging where it lives, and save it | `expo-location` (location), AsyncStorage              |

`demo/storage.json` seeds three plants. `tapframe.config.json` picks the `iphone-16` frame with the
iOS look and sets the demo position for `expo-location` (`shims.expo-location.options.coords`).
`api.sample.test` is a made-up host: the demo never calls it, the runtime replays the HAR.

## Build and preview

```sh
npm ci                                   # once
tapframe doctor                          # 6 shimmed, 0 blocking
tapframe build                           # writes dist/<id>-<version>-<hash>.tapframe
tapframe preview --file dist/<file>.tapframe
```

`tapframe` is the CLI from this repo (`pnpm build`, then `npm link` in `packages/cli`); without linking,
use `node ../../packages/cli/dist/bin.js` instead. To run the app itself in a browser: `npm run web`.
