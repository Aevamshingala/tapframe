// Shim registry (spec › Shims › Flutter plugin map): plugin → shim id + the majors a shim exists
// for. A shim is a Dart package written against one major's public API (build step 1:
// `assets/dart-shims/<plugin>/v<major>/`), so each supported major is listed; the spec's "17.x+"
// rows list the starting major only (DECISIONS M2.2-b). M2.4 confirms the majors on pub.dev.
export type RegistryEntry = { shim: string; majors: readonly string[] };

export const REGISTRY: Readonly<Record<string, RegistryEntry>> = {
  image_picker: { shim: 'camera', majors: ['1'] },
  shared_preferences: { shim: 'storage', majors: ['2'] },
  flutter_secure_storage: { shim: 'secure-storage', majors: ['9'] },
  path_provider: { shim: 'filesystem', majors: ['2'] },
  flutter_local_notifications: { shim: 'notifications', majors: ['17'] },
  geolocator: { shim: 'location', majors: ['12'] },
  in_app_purchase: { shim: 'purchases', majors: ['3'] },
  google_sign_in: { shim: 'auth', majors: ['6'] },
  sign_in_with_apple: { shim: 'auth', majors: ['6'] },
  share_plus: { shim: 'share', majors: ['10'] },
  local_auth: { shim: 'biometrics', majors: ['2'] },
  sensors_plus: { shim: 'sensors', majors: ['6'] },
  vibration: { shim: 'haptics', majors: ['2'] },
};
