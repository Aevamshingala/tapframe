// Attribute parsing for <tap-frame> (spec › Player package › Attributes). Pure: invalid values
// fall back to the documented default instead of throwing.
import { devices, FRAME_COLORS, type FrameColor } from '@tapframe/devices';

export const DEFAULT_DEVICE = 'pixel-8';
export const DEFAULT_RUNTIME_ORIGIN = 'https://run.tapframe.dev';
export const DEFAULT_CONTROLS: readonly Control[] = ['restart', 'back'];

export type Autoplay = 'visible' | 'click' | 'off';
export type Control = 'restart' | 'back' | 'rotate' | 'device' | 'fullscreen';
export type Theme = 'light' | 'dark' | 'auto';
export type Nav = 'gesture' | 'three-button';
export type Scale = 'fit' | number;

const CONTROLS: readonly Control[] = ['restart', 'back', 'rotate', 'device', 'fullscreen'];
const HOSTED_ID = /^tf_[A-Za-z0-9]+$/;

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value?.trim().toLowerCase() as T)
    ? (value!.trim().toLowerCase() as T)
    : fallback;

export const parseAutoplay = (v: string | null): Autoplay =>
  oneOf(v, ['visible', 'click', 'off'] as const, 'click');

export const parseTheme = (v: string | null): Theme =>
  oneOf(v, ['light', 'dark', 'auto'] as const, 'auto');

/** Android navigation style (M1.5-a). A presentation setting of the player, not of the demo. */
export const parseNav = (v: string | null): Nav =>
  oneOf(v, ['gesture', 'three-button'] as const, 'gesture');

/** `look` attribute → `android` | `ios`; absent or invalid → undefined (the device's or the file's look). */
export const parseLook = (v: string | null): 'android' | 'ios' | undefined => {
  const s = v?.trim();
  return s === 'android' || s === 'ios' ? s : undefined;
};

/** Bottom bar height (CSS px) of the Android 3-button nav bar; the gesture bar comes from the preset. */
export const THREE_BUTTON_BAR = 48;

export const parseColor = (v: string | null): FrameColor =>
  oneOf(v, Object.keys(FRAME_COLORS) as FrameColor[], 'black');

/** Comma list in the order given, unknown names dropped, no duplicates. Absent → `restart,back`; empty → none. */
export function parseControls(v: string | null): Control[] {
  if (v === null) return [...DEFAULT_CONTROLS];
  const out: Control[] = [];
  for (const raw of v.split(',')) {
    const c = raw.trim().toLowerCase() as Control;
    if (CONTROLS.includes(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

/** `fit`, or a positive number (0.1–4). Anything else → `fit`. */
export function parseScale(v: string | null): Scale {
  if (v === null || v.trim().toLowerCase() === 'fit' || v.trim() === '') return 'fit';
  const n = Number(v);
  return Number.isFinite(n) && n >= 0.1 && n <= 4 ? n : 'fit';
}

export const isDeviceKey = (v: unknown): v is string =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(devices, v);

/** `device` attribute → preset key or `none`; else the manifest's device; else `pixel-8`. */
export function resolveDevice(attr: string | null, manifestDevice?: unknown): string {
  const v = attr?.trim();
  if (v === 'none' || isDeviceKey(v)) return v;
  return isDeviceKey(manifestDevice) ? manifestDevice : DEFAULT_DEVICE;
}

/** The runtime origin from the attribute (default when absent), or null when it isn't an http(s) URL. */
export function parseRuntimeOrigin(v: string | null): string | null {
  if (v === null || v.trim() === '') return DEFAULT_RUNTIME_ORIGIN;
  try {
    const url = new URL(v.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** Test hooks (`__testSessionMs`) work only against a local runtime. */
export function isLocalOrigin(origin: string): boolean {
  const host = new URL(origin).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export type Source =
  { kind: 'url'; url: string } | { kind: 'hosted'; id: string } | { kind: 'invalid' };

/** `src` → a URL resolved against the page, or a hosted id (not built yet). */
export function parseSrc(v: string | null, baseURI: string): Source {
  const s = v?.trim() ?? '';
  if (s === '') return { kind: 'invalid' };
  if (HOSTED_ID.test(s)) return { kind: 'hosted', id: s };
  try {
    const url = new URL(s, baseURI);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'blob:'
      ? { kind: 'url', url: url.href }
      : { kind: 'invalid' };
  } catch {
    return { kind: 'invalid' };
  }
}

/** A route inside the app: starts with one `/`, no backslashes or control characters (as the runtime checks). */
export function isAppPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 2048 &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    ![...value].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f || c === '\\')
  );
}
