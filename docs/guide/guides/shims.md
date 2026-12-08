---
title: Shims (native features)
description: How Tapframe simulates camera, location, notifications, purchases, sign-in and other native features in the browser. Every shim with its behaviour, options and limits, the React Native and Flutter maps, the noop shim, and how to configure each one.
order: 15
---

# Shims (native features)

## Summary

A browser can't run a phone's native code. When your app uses a native module (the camera, push
notifications, in-app purchases…), Tapframe swaps that module for a **shim** at build time: a
drop-in replacement with the **same exported names and types** that behaves the way a demo needs.

- A shim **never throws**, so your app's code paths keep working.
- Where the real feature shows system UI (a share sheet, a purchase sheet, a biometric prompt, a
  notification banner), the shim asks the **player** to draw it around the app, in the phone frame.
- Each call is logged once to the console as `[tapframe] <module>.<fn>`, which helps when you check
  what a demo touches.
- Shims read their **options** from `tapframe.config.json` › `shims`, and their **data** from your
  seeds (see [Demo data](demo-data.md)).

You don't install anything. `tapframe doctor` tells you which of your dependencies are shimmed,
which already work on the web, and which block the build:

```text
$ npx tapframe doctor
Expo project: 5 dependencies
  works on web  expo-router
  works on web  react-native-svg
  shimmed       expo-haptics (haptics)
  shimmed       expo-camera (camera)
  blocking      react-native-ble-plx: <what to do>
3 work on web, 2 shimmed, 1 blocking: this dependency blocks the web build.
```

`doctor --json` prints the same report as JSON, for scripts and CI.

## Shims at a glance

| Shim id          | What the visitor sees / what your app gets                                                | Expo / React Native packages                                             | Flutter plugins                        |
| ---------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------- |
| `camera`         | A sample photo (yours or the built-in one); optional real webcam on Expo; a shutter flash | `expo-camera`, `expo-image-picker`                                       | `image_picker`                         |
| `haptics`        | The phone frame shakes                                                                    | `expo-haptics`                                                           | `vibration`                            |
| `notifications`  | Permission granted; scheduled notifications slide down as banners after their delay       | `expo-notifications`                                                     | `flutter_local_notifications`          |
| `location`       | A fixed position you choose; a location icon in the status bar                            | `expo-location`                                                          | `geolocator`                           |
| `storage`        | In-memory key/value storage, seeded from your data, reset on restart                      | `@react-native-async-storage/async-storage`                              | `shared_preferences`                   |
| `secure-storage` | Same as `storage`, separate namespace                                                     | `expo-secure-store`                                                      | `flutter_secure_storage`               |
| `filesystem`     | An in-memory file tree seeded from your sample files                                      | `expo-file-system`                                                       | `path_provider` (paths only)           |
| `purchases`      | A store sheet with your products; Buy / Cancel                                            | `react-native-iap`, `react-native-purchases`                             | `in_app_purchase`                      |
| `auth`           | Sign-in succeeds at once as a demo user you choose                                        | `@react-native-google-signin/google-signin`, `expo-apple-authentication` | `google_sign_in`, `sign_in_with_apple` |
| `share`          | The player's share sheet                                                                  | `expo-sharing`                                                           | `share_plus`                           |
| `media-library`  | "Save to photos" downloads the file in the browser and shows a toast                      | `expo-media-library`                                                     | (none in v1)                           |
| `biometrics`     | A Face ID / fingerprint prompt; Approve / Cancel                                          | `expo-local-authentication`                                              | `local_auth`                           |
| `sensors`        | Fixed accelerometer, gyroscope and magnetometer readings at 10 Hz                         | `expo-sensors`                                                           | `sensors_plus`                         |
| `noop`           | Nothing: every function is a harmless no-op (Expo only, opt-in)                           | any package you choose                                                   | —                                      |

Not a shim, but handled for you by the runtime's client script:

- `navigator.vibrate` shakes the frame, which covers React Native's `Vibration` (through
  react-native-web) and Flutter's `HapticFeedback`.
- Network requests are answered from your recorded HAR by the service worker, so no `fetch` shim
  is needed (see [Demo data › Recorded network](demo-data.md#recorded-network-har)).

## Configuring shims

Options go in `tapframe.config.json` › `shims`, keyed by **package name** (the npm package, or the
Flutter plugin such as `"geolocator"`), each with `options` and, for Expo, an optional `mode`.

```json
{
  "device": "iphone-16",
  "shims": {
    "expo-location": { "options": { "coords": { "latitude": 48.8584, "longitude": 2.2945 } } },
    "react-native-iap": {
      "options": {
        "products": [
          { "id": "pro_monthly", "title": "Pro (monthly)", "price": "$4.99" },
          { "id": "pro_yearly", "title": "Pro (yearly)", "price": "$39.99" }
        ]
      }
    },
    "@react-native-google-signin/google-signin": {
      "options": { "user": { "id": "u1", "name": "Alex Demo", "email": "alex@example.com" } }
    },
    "react-native-ble-plx": { "mode": "noop" }
  }
}
```

For Flutter apps, use the plugin name (`"geolocator"`, `"in_app_purchase"`, `"google_sign_in"`…).
When two plugins share a shim (`google_sign_in` and `sign_in_with_apple` both use `auth`), their
options are merged. The formats are in [Flutter option formats](#flutter-option-formats). The whole config file is described in
[Configuration](configuration.md).

## Each shim in detail

### `camera`

**Behaviour.** Taking or picking a photo returns a **sample photo**: the one you put in your seed
files, or the runtime's built-in photo (`/__tapframe/samples/photo.jpg`). The player shows a
shutter flash (`camera.capture`). `CameraView` renders the sample image filling its box.

**Webcam (Expo only).** With `"webcam": true` the shim uses the visitor's real webcam inside the
demo frame after the browser asks for consent: a live `CameraView` preview, one captured frame per
capture. Picking from the library still returns the sample photo. If the webcam is unavailable or
refused, the sample photo is used.

```json
{ "shims": { "expo-camera": { "options": { "webcam": true } } } }
```

**Flutter.** `image_picker` always returns the sample photo (`webcam` is ignored). Choose the photo
with `options.photo`, a path inside your seed files:

```json
{ "shims": { "image_picker": { "options": { "photo": "photos/product.jpg" } } } }
```

### `haptics`

No vibration hardware on the web: the shim tells the player, which **shakes the frame**
(`haptics.impact`, `haptics.notify`). Covers `impactAsync`, `notificationAsync`, `selectionAsync` and
their enums (Expo), and `Vibration.vibrate` with durations, patterns and amplitudes (Flutter
`vibration`; a pattern is one shake, its strength from the highest amplitude).

### `notifications`

Permissions are always granted. A scheduled notification fires after its delay (`setTimeout`) and
the player slides down a **banner** with its title and body. The push token is the fake
`ExponentPushToken[tapframe]`.

```ts
// Your app code keeps working unchanged:
await Notifications.scheduleNotificationAsync({
  content: { title: 'Water your plants', body: 'The fern is thirsty' },
  trigger: { seconds: 5 },
});
// → a banner appears in the phone frame 5 s later
```

Flutter limits: icons, images and actions are ignored; repeating schedules fire once; periodic ones
only while the demo runs; tapping the banner doesn't call `onDidReceiveNotificationResponse`.

### `location`

Permissions are granted and every read returns **one fixed position**. The status bar shows the
location icon. `watchPosition` / position streams emit once.

```json
{
  "shims": {
    "expo-location": { "options": { "coords": { "latitude": 40.7128, "longitude": -74.006 } } }
  }
}
```

Default: London, 51.5072, -0.1276.

### `storage` and `secure-storage`

In-memory key/value stores, seeded from your `seed/storage.json` (`storage` and `secureStorage`
maps) and **reset to the seed on restart**. Covers the full AsyncStorage API, `expo-secure-store`
(`getItemAsync`, `setItemAsync`, `deleteItemAsync`), Flutter `shared_preferences` (all three APIs)
and `flutter_secure_storage`.

```json
// seed/storage.json
{
  "storage": { "onboarding_done": "true", "plants": "[{\"name\":\"Fern\"}]" },
  "secureStorage": { "session_token": "demo-token" }
}
```

On Flutter, a value that parses as a JSON number, boolean or list of strings becomes that type;
anything else stays text. See [Demo data › Storage snapshot](demo-data.md#storage-snapshot).

### `filesystem`

An in-memory file tree seeded from your sample files. Document directory `/demo/documents/`, cache
directory `/demo/cache/`. Seed files are fetched the first time they're read, so
`readDirectoryAsync` lists a seed file only after it has been read.

Flutter `path_provider` returns demo **paths** only: `dart:io` file operations still don't work on
the web, as in any Flutter web app.

### `purchases`

The player shows a **store sheet** for the product; the visitor taps Buy or Cancel and the shim
resolves accordingly. Restore returns the purchases made earlier in the same session.
`react-native-iap` and `react-native-purchases` share products and purchases.

```json
{
  "shims": {
    "react-native-purchases": {
      "options": {
        "products": [
          {
            "id": "pro_monthly",
            "title": "Pro",
            "price": "$4.99",
            "description": "All features",
            "currencyCode": "USD",
            "packageType": "MONTHLY",
            "entitlement": "pro"
          }
        ]
      }
    }
  }
}
```

`description` and `currencyCode` are read by Flutter and react-native-purchases;
`packageType` and `entitlement` by react-native-purchases only. A cancelled react-native-purchases
purchase rejects with the SDK's own cancel error (`userCancelled: true`), as the real SDK does.

### `auth`

Sign-in succeeds immediately as the demo user. No account picker, no Apple dialog.

```json
{
  "shims": {
    "@react-native-google-signin/google-signin": {
      "options": { "user": { "id": "u1", "name": "Alex Demo", "email": "alex@example.com" } }
    }
  }
}
```

Default user: `{ id: 'demo', name: 'Demo User', email: 'demo@example.com' }`.
`AppleAuthenticationButton` renders a styled button. Flutter also accepts `photoUrl` (the image must
be reachable under the demo's CSP).

### `share`

Opens the **player's share sheet** around the app. `expo-sharing`'s `shareAsync` resolves when the
sheet closes (it doesn't say whether the visitor shared or dismissed, and the shim doesn't invent
one). Flutter `share_plus` passes text, title and link; files aren't shown.

### `media-library`

Saving an image downloads the file in the visitor's browser and shows a toast in the frame. Expo
only in v1 (no Flutter plugin maps to it).

### `biometrics`

The player shows a biometric prompt; Approve or Cancel decides the result. A cancelled Flutter
`local_auth` prompt returns `false` instead of throwing.

### `sensors`

Fixed readings, emitted at up to 10 Hz:

```json
{
  "shims": {
    "expo-sensors": {
      "options": {
        "values": {
          "accelerometer": { "x": 0, "y": 1, "z": 0 },
          "gyroscope": { "x": 0, "y": 0, "z": 0 },
          "magnetometer": { "x": 0, "y": 22, "z": -42 }
        }
      }
    }
  }
}
```

Expo reports the accelerometer in **g** (so `y: 1` is gravity); Flutter in m/s² (default
`0 / 9.81 / 0`). Flutter also has `userAccelerometer` and `barometer` (`{ "pressure": 1013.25 }`).

### `noop` (Expo only)

For a native module that has no shim and that your demo can live without. Instead of blocking the
build, the module is replaced by a harmless stand-in:

```json
{ "shims": { "react-native-ble-plx": { "mode": "noop" } } }
```

Every export becomes a function. Names ending in `Async` return a resolved promise (of `undefined`);
all others return `undefined`, so a component from that module renders nothing. Guard the feature in
your app if it needs a real value:

```ts
import { isDemo } from './demo'; // see "Detecting demo mode" in the Expo guide

if (!isDemo) {
  await manager.startDeviceScan(null, null, onDevice);
}
```

## React Native module map

| Package                                     | Shim id          | API covered                                                                                                                                                         |
| ------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expo-camera`                               | `camera`         | `CameraView` (renders the sample image), `useCameraPermissions`, `takePictureAsync` via ref                                                                         |
| `expo-image-picker`                         | `camera`         | `launchCameraAsync`, `launchImageLibraryAsync`, permission hooks and request functions                                                                              |
| `expo-haptics`                              | `haptics`        | `impactAsync`, `notificationAsync`, `selectionAsync`, enums                                                                                                         |
| `expo-notifications`                        | `notifications`  | `scheduleNotificationAsync`, `getPermissionsAsync`, `requestPermissionsAsync`, `getExpoPushTokenAsync`, `setNotificationHandler`, `addNotificationReceivedListener` |
| `expo-location`                             | `location`       | `requestForegroundPermissionsAsync`, `getCurrentPositionAsync`, `watchPositionAsync`, `getLastKnownPositionAsync`                                                   |
| `@react-native-async-storage/async-storage` | `storage`        | The full default export API                                                                                                                                         |
| `expo-secure-store`                         | `secure-storage` | `getItemAsync`, `setItemAsync`, `deleteItemAsync`                                                                                                                   |
| `expo-file-system`                          | `filesystem`     | `documentDirectory`, `cacheDirectory`, `readAsStringAsync`, `writeAsStringAsync`, `getInfoAsync`, `deleteAsync`, `makeDirectoryAsync`, `readDirectoryAsync`         |
| `react-native-iap`                          | `purchases`      | `initConnection`, `getProducts`, `requestPurchase`, `finishTransaction`, purchase listeners                                                                         |
| `react-native-purchases`                    | `purchases`      | `configure`, `getOfferings`, `purchasePackage`, `getCustomerInfo`, `restorePurchases`                                                                               |
| `@react-native-google-signin/google-signin` | `auth`           | `GoogleSignin.configure`, `signIn`, `signOut`, `getCurrentUser`                                                                                                     |
| `expo-apple-authentication`                 | `auth`           | `signInAsync`, `isAvailableAsync`, `AppleAuthenticationButton`                                                                                                      |
| `expo-sharing`                              | `share`          | `isAvailableAsync`, `shareAsync`                                                                                                                                    |
| `expo-media-library`                        | `media-library`  | `requestPermissionsAsync`, `saveToLibraryAsync`, `createAssetAsync`                                                                                                 |
| `expo-local-authentication`                 | `biometrics`     | `hasHardwareAsync`, `isEnrolledAsync`, `authenticateAsync`                                                                                                          |
| `expo-sensors`                              | `sensors`        | `Accelerometer`, `Gyroscope`, `Magnetometer` listeners and `setUpdateInterval`                                                                                      |

Packages that already run on the web (for example `expo-router`, `react-native-svg`,
`react-native-reanimated`, `react-native-gesture-handler`, `react-native-safe-area-context`,
`expo-font`, `expo-image`) need no shim; `doctor` marks them `web`. The rules are in
[Expo / React Native apps](expo-apps.md#how-dependencies-are-classified).

## Flutter plugin map

Each Flutter shim targets one **major version** of the plugin, and some need a newer Flutter than
Tapframe's own minimum (3.22). `doctor` shows this and `tapframe build` enforces it (exit 4).

| Plugin                        | Shim id          | Major | Needs Flutter | API covered                                                                                            |
| ----------------------------- | ---------------- | ----- | ------------- | ------------------------------------------------------------------------------------------------------ |
| `image_picker`                | `camera`         | 1.x   | 3.41          | `pickImage`, `pickMultiImage`, `pickMedia`, `pickMultipleMedia` (`XFile`); `pickVideo` → null          |
| `shared_preferences`          | `storage`        | 2.x   | 3.22          | `SharedPreferences`, `SharedPreferencesAsync`, `SharedPreferencesWithCache`                            |
| `flutter_secure_storage`      | `secure-storage` | 11.x  | 3.32          | `read`, `write`, `delete`, `readAll`, `deleteAll`, `containsKey`                                       |
| `path_provider`               | `filesystem`     | 2.x   | 3.22          | Documents, temporary, support, library and cache directories (demo paths)                              |
| `flutter_local_notifications` | `notifications`  | 23.x  | 3.44          | `initialize`, `show`, `zonedSchedule`, `periodicallyShow`, pending, `cancel`, `cancelAll`, permissions |
| `geolocator`                  | `location`       | 14.x  | 3.24          | Permissions, service check, current / last position, position stream, distance and bearing             |
| `in_app_purchase`             | `purchases`      | 3.x   | 3.22          | `isAvailable`, `queryProductDetails`, buy, `completePurchase`, `restorePurchases`, `purchaseStream`    |
| `google_sign_in`              | `auth`           | 7.x   | 3.29          | `initialize`, `authenticate`, lightweight auth, events, `authorizationClient`, sign out                |
| `sign_in_with_apple`          | `auth`           | 8.x   | 3.44          | `getAppleIDCredential`, `isAvailable`, `getCredentialState`, `SignInWithAppleButton`                   |
| `share_plus`                  | `share`          | 13.x  | 3.38.1        | `SharePlus.instance.share(ShareParams)` and the deprecated `Share.*` calls                             |
| `local_auth`                  | `biometrics`     | 3.x   | 3.38          | `canCheckBiometrics`, `isDeviceSupported`, `getAvailableBiometrics`, `authenticate`                    |
| `sensors_plus`                | `sensors`        | 7.x   | 3.22          | Accelerometer, user accelerometer, gyroscope, magnetometer and barometer streams                       |
| `vibration`                   | `haptics`        | 3.x   | 3.22          | `vibrate` (duration, pattern, amplitude, preset), capability checks, `cancel`                          |

Using **Flutter 3.50.1** (what the project tests with) covers every shim. An app on another major of
a plugin gets a note from `doctor`; see [Flutter apps](flutter-apps.md#flutter-versions-and-shims).

### Flutter option formats

| Shim id     | Option format                                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------------------------- |
| `storage`   | Seeds from `seed/storage.json` › `storage`; JSON numbers, booleans and string lists keep their type                   |
| `sensors`   | `values`: `accelerometer`, `userAccelerometer`, `gyroscope`, `magnetometer` as `{x,y,z}`, `barometer` as `{pressure}` |
| `purchases` | `products`: `[{ id, title, price, description?, currencyCode? }]`; `currencyCode` defaults to `USD`                   |
| `location`  | `coords`: `{ latitude, longitude }`                                                                                   |
| `auth`      | `user`: `{ id, name, email, photoUrl? }` (both sign-in plugins)                                                       |
| `camera`    | `photo`: a path in your seed files; `webcam` is ignored                                                               |

### Flutter limitations per plugin

All of these are demo behaviour, not errors:

| Plugin                      | Limitation                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| image_picker                | Sample photo only; size and quality ignored; multi-pick returns one photo; video picks → null |
| shared_preferences          | `getDouble` on a whole-number seed fails (it's an int); `setPrefix` hides the legacy seeds    |
| flutter_secure_storage      | Platform options ignored                                                                      |
| path_provider               | Paths only; `dart:io` file operations still throw on the web                                  |
| flutter_local_notifications | Title and body only; repeats fire once; tapping doesn't call the response handler             |
| geolocator                  | One fixed position; streams emit once                                                         |
| in_app_purchase             | Products from options only; store country US                                                  |
| google_sign_in              | No account picker; the demo user signs in at once                                             |
| sign_in_with_apple          | No dialog                                                                                     |
| share_plus                  | Files aren't passed to the sheet                                                              |
| local_auth                  | Cancel returns `false` instead of throwing                                                    |
| sensors_plus                | Fixed readings at 10 Hz whatever `samplingPeriod` asks                                        |
| vibration                   | Patterns are one impact; `cancel` does nothing                                                |

## When a module blocks the build

`doctor` (exit 1) and `build` (exit 3) stop on a dependency with native code and no shim. Your
options, in order of preference:

1. **Use `mode: "noop"`** (Expo) if the demo can do without the feature.
2. **Guard the code** so the demo never calls it, using the demo flag
   (`process.env.EXPO_PUBLIC_TAPFRAME === '1'` in Expo, `Tapframe.isDemo` in Flutter).
3. **Remove the dependency** from the demo build.

Need a shim that doesn't exist? Open an issue with the package name, its version and the calls your
app makes. Contributors: the checklist is in the spec under Shims › Writing a new shim.
