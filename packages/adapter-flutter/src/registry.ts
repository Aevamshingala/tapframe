// Shim registry (spec › Shims › Flutter plugin map): plugin → shim id + the majors a shim exists
// for. A shim is a Dart package written against one major's public API (build step 1:
// `assets/dart-shims/<plugin>/v<major>/`, from dart/tapframe_shims/), so each supported major is
// listed (DECISIONS M2.2-b). M2.4 set them to the current pub.dev majors (DECISIONS M2.4-a).
//
// `requires` is each shim's minimum per major (DECISIONS M2.4-c): `dart` is the shim pubspec's
// `sdk` floor and `flutter` the first Flutter that satisfies both its `flutter` and `sdk` floors
// (geolocator allows Flutter 2.8 but needs Dart 3.5, so Flutter 3.24). `doctor` shows it without
// running Flutter; build step 1 compares the shim's pubspec with the installed SDK. shims.test.ts
// checks these values against the pubspecs.
export type ShimRequirement = { flutter: string; dart: string };
export type RegistryEntry = {
  shim: string;
  majors: readonly string[];
  requires: Readonly<Record<string, ShimRequirement>>;
};

const entry = (shim: string, major: string, flutter: string, dart: string): RegistryEntry => ({
  shim,
  majors: [major],
  requires: { [major]: { flutter, dart } },
});

export const REGISTRY: Readonly<Record<string, RegistryEntry>> = {
  image_picker: entry('camera', '1', '3.41.0', '3.11.0'),
  shared_preferences: entry('storage', '2', '3.22.0', '3.4.0'),
  flutter_secure_storage: entry('secure-storage', '11', '3.32.0', '3.8.0'),
  path_provider: entry('filesystem', '2', '3.22.0', '3.4.0'),
  flutter_local_notifications: entry('notifications', '23', '3.44.0', '3.12.0'),
  geolocator: entry('location', '14', '3.24.0', '3.5.0'),
  in_app_purchase: entry('purchases', '3', '3.22.0', '3.4.0'),
  google_sign_in: entry('auth', '7', '3.29.0', '3.7.0'),
  sign_in_with_apple: entry('auth', '8', '3.44.0', '3.12.0'),
  share_plus: entry('share', '13', '3.38.1', '3.10.0'),
  local_auth: entry('biometrics', '3', '3.38.0', '3.10.0'),
  sensors_plus: entry('sensors', '7', '3.19.0', '3.3.0'),
  vibration: entry('haptics', '3', '3.22.0', '3.4.0'),
};

/** The doctor note for a shimmed plugin: the Flutter/Dart its shim needs (DECISIONS M2.4-h). */
export function requirementNote(req: ShimRequirement): string {
  return `shim needs Flutter ${req.flutter} (Dart ${req.dart}) or newer`;
}
