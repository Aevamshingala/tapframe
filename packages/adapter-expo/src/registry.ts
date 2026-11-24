// Shim registry (spec › Shims › React Native module map): package name → shim id.
export const REGISTRY: Readonly<Record<string, string>> = {
  'expo-camera': 'camera',
  'expo-image-picker': 'camera',
  'expo-haptics': 'haptics',
  'expo-notifications': 'notifications',
  'expo-location': 'location',
  '@react-native-async-storage/async-storage': 'storage',
  'expo-secure-store': 'secure-storage',
  'expo-file-system': 'filesystem',
  'react-native-iap': 'purchases',
  'react-native-purchases': 'purchases',
  '@react-native-google-signin/google-signin': 'auth',
  'expo-apple-authentication': 'auth',
  'expo-sharing': 'share',
  'expo-media-library': 'media-library',
  'expo-local-authentication': 'biometrics',
  'expo-sensors': 'sensors',
};

/** The generic shim for `shims: { "<pkg>": { "mode": "noop" } }` (scan rule 4). */
export const NOOP_SHIM = 'noop';
