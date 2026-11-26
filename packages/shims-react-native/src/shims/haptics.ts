// `haptics` shim → expo-haptics: nothing happens locally; the player is told (`haptics.impact`,
// `haptics.notify`).
import { emit } from '@tapframe/bridge-client';
import { asyncFn } from '../lib/fn.js';

const MODULE = 'expo-haptics';

export const ImpactFeedbackStyle = {
  Light: 'light',
  Medium: 'medium',
  Heavy: 'heavy',
  Soft: 'soft',
  Rigid: 'rigid',
} as const;

export const NotificationFeedbackType = {
  Success: 'success',
  Warning: 'warning',
  Error: 'error',
} as const;

/** The bridge knows light, medium and heavy: soft feels light, rigid feels heavy. */
const IMPACT: Record<string, 'light' | 'medium' | 'heavy'> = {
  light: 'light',
  soft: 'light',
  medium: 'medium',
  heavy: 'heavy',
  rigid: 'heavy',
};
const NOTIFY = new Set(['success', 'warning', 'error']);

export const impactAsync = asyncFn(
  MODULE,
  'impactAsync',
  (style: string = ImpactFeedbackStyle.Medium) =>
    emit('haptics.impact', { style: IMPACT[String(style)] ?? 'medium' }),
  () => undefined,
);

export const notificationAsync = asyncFn(
  MODULE,
  'notificationAsync',
  (type: string = NotificationFeedbackType.Success) =>
    emit('haptics.notify', { type: NOTIFY.has(String(type)) ? String(type) : 'success' }),
  () => undefined,
);

export const selectionAsync = asyncFn(
  MODULE,
  'selectionAsync',
  () => emit('haptics.impact', { style: 'light' }),
  () => undefined,
);
