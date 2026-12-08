// @vitest-environment node
// Every shim: the exported names of the registry's "API to cover in v1" (spec › React Native module
// map), never throws or rejects whatever it's called with, and logs each call once. Runs without a
// DOM: cheaper to start, and a shim must cope with a missing browser API too.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { load, mockTapframe, resetGlobals } from './test/setup.js';

/** Package → shim id → the names the package's users import. */
const API: Record<string, { shim: string; names: string[]; defaultExport?: string[] }> = {
  'expo-camera': {
    shim: 'camera',
    names: ['CameraView', 'useCameraPermissions', 'useMicrophonePermissions', 'Camera'],
  },
  'expo-image-picker': {
    shim: 'camera',
    names: [
      'launchCameraAsync',
      'launchImageLibraryAsync',
      'useCameraPermissions',
      'useMediaLibraryPermissions',
      'requestCameraPermissionsAsync',
      'requestMediaLibraryPermissionsAsync',
      'getCameraPermissionsAsync',
      'getMediaLibraryPermissionsAsync',
      'MediaTypeOptions',
    ],
  },
  'expo-haptics': {
    shim: 'haptics',
    names: [
      'impactAsync',
      'notificationAsync',
      'selectionAsync',
      'ImpactFeedbackStyle',
      'NotificationFeedbackType',
    ],
  },
  'expo-notifications': {
    shim: 'notifications',
    names: [
      'scheduleNotificationAsync',
      'getPermissionsAsync',
      'requestPermissionsAsync',
      'getExpoPushTokenAsync',
      'setNotificationHandler',
      'addNotificationReceivedListener',
      'AndroidImportance',
      'SchedulableTriggerInputTypes',
    ],
  },
  'expo-location': {
    shim: 'location',
    names: [
      'requestForegroundPermissionsAsync',
      'getCurrentPositionAsync',
      'watchPositionAsync',
      'getLastKnownPositionAsync',
      'Accuracy',
    ],
  },
  '@react-native-async-storage/async-storage': {
    shim: 'storage',
    names: [],
    defaultExport: [
      'getItem',
      'setItem',
      'removeItem',
      'mergeItem',
      'clear',
      'getAllKeys',
      'flushGetRequests',
      'multiGet',
      'multiSet',
      'multiRemove',
      'multiMerge',
    ],
  },
  'expo-secure-store': {
    shim: 'secure-storage',
    names: ['getItemAsync', 'setItemAsync', 'deleteItemAsync'],
  },
  'expo-file-system': {
    shim: 'filesystem',
    names: [
      'documentDirectory',
      'cacheDirectory',
      'readAsStringAsync',
      'writeAsStringAsync',
      'getInfoAsync',
      'deleteAsync',
      'makeDirectoryAsync',
      'readDirectoryAsync',
    ],
  },
  'react-native-iap': {
    shim: 'purchases',
    names: [
      'initConnection',
      'getProducts',
      'requestPurchase',
      'finishTransaction',
      'purchaseUpdatedListener',
      'purchaseErrorListener',
    ],
  },
  'react-native-purchases': {
    shim: 'purchases',
    names: ['PURCHASES_ERROR_CODE', 'PACKAGE_TYPE', 'LOG_LEVEL', 'PRODUCT_CATEGORY'],
    defaultExport: [
      'configure',
      'getOfferings',
      'purchasePackage',
      'getCustomerInfo',
      'restorePurchases',
      'addCustomerInfoUpdateListener',
      'removeCustomerInfoUpdateListener',
      'logIn',
      'logOut',
      'setLogLevel',
    ],
  },
  '@react-native-google-signin/google-signin': {
    shim: 'auth',
    names: ['GoogleSignin', 'statusCodes'],
  },
  'expo-apple-authentication': {
    shim: 'auth',
    names: [
      'signInAsync',
      'isAvailableAsync',
      'AppleAuthenticationButton',
      'AppleAuthenticationScope',
      'AppleAuthenticationButtonType',
      'AppleAuthenticationButtonStyle',
      'AppleAuthenticationCredentialState',
    ],
  },
  'expo-sharing': { shim: 'share', names: ['isAvailableAsync', 'shareAsync'] },
  'expo-media-library': {
    shim: 'media-library',
    names: ['requestPermissionsAsync', 'saveToLibraryAsync', 'createAssetAsync'],
  },
  'expo-local-authentication': {
    shim: 'biometrics',
    names: ['hasHardwareAsync', 'isEnrolledAsync', 'authenticateAsync'],
  },
  'expo-sensors': {
    shim: 'sensors',
    names: ['Accelerometer', 'Gyroscope', 'Magnetometer'],
  },
};

const SHIM_IDS = [...new Set(Object.values(API).map((a) => a.shim))];

/**
 * The one sanctioned rejection (DECISIONS M3.5): react-native-purchases' purchase calls reject with
 * the SDK's cancel error when the sheet is cancelled, or there's no player to answer it.
 */
const REJECTS_WITH_CANCEL = /^default\.purchase/;

const isClass = (f: unknown) =>
  typeof f === 'function' && /^class\b/.test(Function.prototype.toString.call(f));

/** Every function a module exposes, including methods of exported objects; not error classes. */
function functionsOf(mod: Record<string, unknown>): [string, (...a: unknown[]) => unknown][] {
  const out: [string, (...a: unknown[]) => unknown][] = [];
  for (const [name, value] of Object.entries(mod)) {
    if (isClass(value)) continue;
    if (typeof value === 'function') out.push([name, value as (...a: unknown[]) => unknown]);
    else if (value && typeof value === 'object' && !('forwardRef' in value)) {
      for (const [k, v] of Object.entries(value)) {
        if (typeof v === 'function' && !isClass(v)) {
          out.push([`${name}.${k}`, v as (...a: unknown[]) => unknown]);
        }
      }
    }
  }
  return out;
}

const ARGS: unknown[][] = [
  [],
  [undefined, undefined, undefined],
  [null, null, null],
  ['x', 42, 'y'],
  [{}, {}, {}],
  [{ uri: 7, skus: 'no', trigger: { seconds: 'x' } }, () => {}],
  [42, 'nope', Symbol('s')],
];

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  resetGlobals();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('shim API', () => {
  it.each(Object.entries(API))(
    '%s exports the registry API',
    async (pkg, { shim, names, defaultExport }) => {
      const mod = await load(shim);
      for (const name of names) expect(mod[name], `${pkg}.${name}`).toBeDefined();
      if (defaultExport) {
        const def = mod.default as Record<string, unknown>;
        for (const name of defaultExport)
          expect(typeof def[name], `${pkg}.default.${name}`).toBe('function');
      }
    },
  );

  it('expo-file-system exposes its directories as file:// URIs', async () => {
    const fs = await load('filesystem');
    expect(fs.documentDirectory).toBe('file:///demo/documents/');
    expect(fs.cacheDirectory).toBe('file:///demo/cache/');
  });

  it.each(SHIM_IDS)('%s never throws or rejects, with or without a player', async (id) => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    for (const withPlayer of [false, true]) {
      // With a player, requests get garbage replies; without one, they time out at once.
      if (withPlayer) {
        mockTapframe({
          replies: {
            'share.open': 'garbage',
            'purchase.sheet': { result: 42 },
            'biometric.prompt': null,
            'camera.capture': {},
          },
        });
      }
      const mod = await load(id);
      const pending: [string, Promise<unknown>][] = [];
      for (const [name, fn] of functionsOf(mod)) {
        for (const args of ARGS) {
          let result: unknown;
          expect(() => (result = fn(...args)), `${id}.${name}`).not.toThrow();
          if (result instanceof Promise) pending.push([name, result]);
        }
      }
      const settled = Promise.allSettled(pending.map(([, p]) => p));
      await vi.runAllTimersAsync();
      for (const [i, r] of (await settled).entries()) {
        const name = pending[i]![0];
        if (r.status === 'fulfilled') continue;
        expect(name, `${id}.${name} rejected`).toMatch(REJECTS_WITH_CANCEL);
        expect(r.reason).toMatchObject({ code: '1', userCancelled: true });
      }
      resetGlobals();
    }
  });

  it.each(SHIM_IDS)('%s logs each call once as [tapframe] <module>.<fn>', async (id) => {
    vi.useFakeTimers();
    const info = vi.mocked(console.info);
    const mod = await load(id);
    const fns = functionsOf(mod);
    for (const [, fn] of fns) {
      for (let i = 0; i < 2; i++) {
        const result = fn();
        if (result instanceof Promise) result.catch(() => {}); // purchase calls reject on cancel
      }
    }
    await vi.runAllTimersAsync();
    const lines = info.mock.calls.map((c) => String(c[0]));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/^\[tapframe\] [@\w/|.-]+\.\w+$/);
    expect(new Set(lines).size).toBe(lines.length);
  });
});
