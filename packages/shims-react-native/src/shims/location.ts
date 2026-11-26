// `location` shim → expo-location: permissions granted; positions are `options.coords` (default
// 51.5072, -0.1276); `watchPositionAsync` emits once. The player shows its location icon
// (`location.icon`) while a watch is active and briefly after each one-off read.
import { emit, shimOptions } from '@tapframe/bridge-client';
import { asyncFn, isObject, notify } from '../lib/fn.js';
import { permissionFn, permissionHook } from '../lib/permissions.js';

const MODULE = 'expo-location';
const DEFAULT_COORDS = { latitude: 51.5072, longitude: -0.1276 };
/** How long the icon stays after a one-off read. */
const ICON_MS = 2000;

export { PermissionStatus } from '../lib/permissions.js';

export const Accuracy = {
  Lowest: 1,
  Low: 2,
  Balanced: 3,
  High: 4,
  Highest: 5,
  BestForNavigation: 6,
} as const;

function coords() {
  const c = shimOptions('location').coords;
  const lat = isObject(c) ? c.latitude : undefined;
  const lon = isObject(c) ? c.longitude : undefined;
  return typeof lat === 'number' && typeof lon === 'number' && isFinite(lat) && isFinite(lon)
    ? { latitude: lat, longitude: lon }
    : DEFAULT_COORDS;
}

const position = () => ({
  coords: {
    ...coords(),
    altitude: null,
    accuracy: 5,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: Date.now(),
  mocked: false,
});

let watchers = 0;
let iconOn = false;
let iconTimer: ReturnType<typeof setTimeout> | undefined;

function icon(active: boolean) {
  if (active === iconOn) return;
  iconOn = active;
  emit('location.icon', { active });
}

/** Shows the icon now and hides it `ICON_MS` later unless a watch is still running. */
function pulse() {
  icon(true);
  clearTimeout(iconTimer);
  iconTimer = setTimeout(() => {
    if (watchers === 0) icon(false);
  }, ICON_MS);
}

export const getCurrentPositionAsync = asyncFn(
  MODULE,
  'getCurrentPositionAsync',
  () => (pulse(), position()),
  position,
);

export const getLastKnownPositionAsync = asyncFn(
  MODULE,
  'getLastKnownPositionAsync',
  () => position(),
  position,
);

export const watchPositionAsync = asyncFn(
  MODULE,
  'watchPositionAsync',
  (_options: unknown, callback: (location: ReturnType<typeof position>) => void) => {
    watchers++;
    icon(true);
    const timer = setTimeout(() => notify([callback], position()), 0);
    let removed = false;
    return {
      remove() {
        if (removed) return;
        removed = true;
        clearTimeout(timer);
        if (--watchers === 0) pulse();
      },
    };
  },
  () => ({ remove() {} }),
);

export const hasServicesEnabledAsync = asyncFn(
  MODULE,
  'hasServicesEnabledAsync',
  () => true,
  () => true,
);

export const requestForegroundPermissionsAsync = permissionFn(
  MODULE,
  'requestForegroundPermissionsAsync',
);
export const getForegroundPermissionsAsync = permissionFn(MODULE, 'getForegroundPermissionsAsync');
export const requestBackgroundPermissionsAsync = permissionFn(
  MODULE,
  'requestBackgroundPermissionsAsync',
);
export const getBackgroundPermissionsAsync = permissionFn(MODULE, 'getBackgroundPermissionsAsync');
export const useForegroundPermissions = permissionHook(
  MODULE,
  'useForegroundPermissions',
  'Foreground',
);
export const useBackgroundPermissions = permissionHook(
  MODULE,
  'useBackgroundPermissions',
  'Background',
);
