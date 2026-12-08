// `sensors` shim → expo-sensors: Accelerometer, Gyroscope, Magnetometer (plus Barometer and
// MagnetometerUncalibrated) emit a fixed reading at 10 Hz while they have listeners. Readings come
// from `options.values`, the format the Flutter sensors shim reads (spec › Flutter shims › Options):
// `{ accelerometer, gyroscope, magnetometer: { x, y, z }, barometer: { pressure } }`, defaulting to
// a phone held upright and still; a missing axis keeps its default. `setUpdateInterval` slows a
// sensor down but never past 10 Hz. DeviceMotion, LightSensor and Pedometer report themselves
// unavailable and never emit.
//
// Units follow expo-sensors, not the options: the accelerometer reports g, so the m/s² option is
// divided by Android's GRAVITY_EARTH as expo-sensors does there; with the iOS look its sign is
// flipped, as Core Motion reports gravity (an upright phone reads y = -1 on iOS, +1 on Android).
import { platformLook, shimOptions } from '@tapframe/bridge-client';
import { asyncFn, isObject, notify, syncFn } from '../lib/fn.js';
import { grantedResponse } from '../lib/permissions.js';

const MODULE = 'expo-sensors';
/** Spec › Shims › sensors: 10 Hz, also the fastest a sensor emits. */
const MIN_INTERVAL_MS = 100;
/** android.hardware.SensorManager.GRAVITY_EARTH, which expo-sensors divides by. */
const GRAVITY_EARTH = 9.80665;

type Axes = { x: number; y: number; z: number };

const DEFAULTS: Record<'accelerometer' | 'gyroscope' | 'magnetometer', Axes> = {
  accelerometer: { x: 0, y: 9.81, z: 0 },
  gyroscope: { x: 0, y: 0, z: 0 },
  magnetometer: { x: 0, y: 22, z: -42 },
};
const DEFAULT_PRESSURE = 1013.25;

const num = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

function optionValues(sensor: string): Record<string, unknown> {
  const values = shimOptions('sensors').values;
  const v = isObject(values) ? values[sensor] : undefined;
  return isObject(v) ? v : {};
}

/** `options.values.<sensor>` as x, y, z; a missing axis keeps its default. */
function reading(sensor: keyof typeof DEFAULTS): Axes {
  const v = optionValues(sensor);
  const d = DEFAULTS[sensor];
  return { x: num(v.x, d.x), y: num(v.y, d.y), z: num(v.z, d.z) };
}

function accelerometer(): Axes {
  const { x, y, z } = reading('accelerometer');
  const k = (platformLook() === 'ios' ? -1 : 1) / GRAVITY_EARTH;
  const g = (v: number) => v * k || 0; // no -0
  return { x: g(x), y: g(y), z: g(z) };
}

function barometer(): { pressure: number; relativeAltitude?: number } {
  const pressure = num(optionValues('barometer').pressure, DEFAULT_PRESSURE);
  // relativeAltitude is iOS-only in expo-sensors.
  return platformLook() === 'ios' ? { pressure, relativeAltitude: 0 } : { pressure };
}

/** Seconds, like the native timestamps (a monotonic clock, not the wall clock). */
const timestamp = () =>
  (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

type Listener<M> = (measurement: M) => void;
type Subscription = { remove(): void };

/**
 * One expo-sensors `DeviceSensor`: the same listener added twice is two subscriptions, as with
 * Expo's event emitter. The timer runs only while there are listeners.
 */
function sensor<M extends object>(name: string, read: (() => M) | null) {
  const entries = new Set<{ listener: Listener<M & { timestamp: number }> }>();
  let intervalMs = MIN_INTERVAL_MS;
  let timer: ReturnType<typeof setInterval> | undefined;
  let first: ReturnType<typeof setTimeout> | undefined;

  const tick = () => {
    if (!read) return;
    notify(
      [...entries].map((e) => e.listener),
      { ...read(), timestamp: timestamp() },
    );
  };
  const stop = () => {
    clearTimeout(first);
    clearInterval(timer);
    first = timer = undefined;
  };
  const sync = () => {
    if (entries.size === 0 || !read) return stop();
    if (timer === undefined) first = setTimeout(tick, 0);
    else clearInterval(timer);
    timer = setInterval(tick, intervalMs);
  };
  const fn = <A extends unknown[], R>(method: string, impl: (...args: A) => R, fallback: () => R) =>
    syncFn(MODULE, `${name}.${method}`, impl, fallback);

  return {
    addListener: fn(
      'addListener',
      (listener: Listener<M & { timestamp: number }>): Subscription => {
        if (typeof listener !== 'function') return { remove() {} };
        const entry = { listener };
        entries.add(entry);
        if (entries.size === 1) sync();
        return {
          remove() {
            if (entries.delete(entry) && entries.size === 0) stop();
          },
        };
      },
      (): Subscription => ({ remove() {} }),
    ),
    hasListeners: fn(
      'hasListeners',
      () => entries.size > 0,
      () => false,
    ),
    getListenerCount: fn(
      'getListenerCount',
      () => entries.size,
      () => 0,
    ),
    removeAllListeners: fn(
      'removeAllListeners',
      () => {
        entries.clear();
        stop();
      },
      () => undefined,
    ),
    /** Deprecated in expo-sensors: `subscription.remove()`. */
    removeSubscription: fn(
      'removeSubscription',
      (subscription: Subscription) => {
        if (isObject(subscription) && typeof subscription.remove === 'function') {
          subscription.remove();
        }
      },
      () => undefined,
    ),
    setUpdateInterval: fn(
      'setUpdateInterval',
      (ms: number) => {
        if (typeof ms !== 'number' || !Number.isFinite(ms)) return;
        intervalMs = Math.max(MIN_INTERVAL_MS, ms);
        if (timer !== undefined) sync();
      },
      () => undefined,
    ),
    isAvailableAsync: asyncFn(
      MODULE,
      `${name}.isAvailableAsync`,
      () => read !== null,
      () => false,
    ),
    getPermissionsAsync: asyncFn(
      MODULE,
      `${name}.getPermissionsAsync`,
      grantedResponse,
      grantedResponse,
    ),
    requestPermissionsAsync: asyncFn(
      MODULE,
      `${name}.requestPermissionsAsync`,
      grantedResponse,
      grantedResponse,
    ),
  };
}

export const Accelerometer = sensor('Accelerometer', accelerometer);
export const Gyroscope = sensor('Gyroscope', () => reading('gyroscope'));
export const Magnetometer = sensor('Magnetometer', () => reading('magnetometer'));
export const MagnetometerUncalibrated = sensor('MagnetometerUncalibrated', () =>
  reading('magnetometer'),
);
export const Barometer = sensor('Barometer', barometer);
export const DeviceMotion = Object.assign(sensor('DeviceMotion', null), {
  Gravity: GRAVITY_EARTH,
});
export const LightSensor = sensor('LightSensor', null);

export const DeviceMotionOrientation = {
  Portrait: 0,
  RightLandscape: 90,
  UpsideDown: 180,
  LeftLandscape: -90,
} as const;

export const Pedometer = {
  isAvailableAsync: asyncFn(
    MODULE,
    'Pedometer.isAvailableAsync',
    () => false,
    () => false,
  ),
  getStepCountAsync: asyncFn(
    MODULE,
    'Pedometer.getStepCountAsync',
    () => ({ steps: 0 }),
    () => ({ steps: 0 }),
  ),
  watchStepCount: syncFn(
    MODULE,
    'Pedometer.watchStepCount',
    (): Subscription => ({ remove() {} }),
    (): Subscription => ({ remove() {} }),
  ),
  getPermissionsAsync: asyncFn(
    MODULE,
    'Pedometer.getPermissionsAsync',
    grantedResponse,
    grantedResponse,
  ),
  requestPermissionsAsync: asyncFn(
    MODULE,
    'Pedometer.requestPermissionsAsync',
    grantedResponse,
    grantedResponse,
  ),
};
