// `secure-storage` shim → expo-secure-store: like `storage`, in its own in-memory namespace seeded
// from the `secureStorage` map of seed/storage.json. Options (keychain service, access) are ignored.
import { seedStorage } from '@tapframe/bridge-client';
import { asyncFn, syncFn } from '../lib/fn.js';
import { keyValueStore } from '../lib/kv.js';

const MODULE = 'expo-secure-store';
const store = keyValueStore(seedStorage('secureStorage'));

// Keychain accessibility constants, as in expo-secure-store.
export const AFTER_FIRST_UNLOCK = 0;
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 1;
export const ALWAYS = 2;
export const WHEN_PASSCODE_SET_THIS_DEVICE_ONLY = 3;
export const ALWAYS_THIS_DEVICE_ONLY = 4;
export const WHEN_UNLOCKED = 5;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 6;

export const isAvailableAsync = asyncFn(
  MODULE,
  'isAvailableAsync',
  () => true,
  () => true,
);

export const getItemAsync = asyncFn(
  MODULE,
  'getItemAsync',
  (key: string) => store.get(key),
  () => null,
);

export const setItemAsync = asyncFn(
  MODULE,
  'setItemAsync',
  (key: string, value: string) => store.set(key, value),
  () => undefined,
);

export const deleteItemAsync = asyncFn(
  MODULE,
  'deleteItemAsync',
  (key: string) => store.remove(key),
  () => undefined,
);

export const getItem = syncFn(
  MODULE,
  'getItem',
  (key: string) => store.get(key),
  () => null,
);

export const setItem = syncFn(
  MODULE,
  'setItem',
  (key: string, value: string) => store.set(key, value),
  () => undefined,
);

export const canUseBiometricAuthentication = syncFn(
  MODULE,
  'canUseBiometricAuthentication',
  () => false,
  () => false,
);
