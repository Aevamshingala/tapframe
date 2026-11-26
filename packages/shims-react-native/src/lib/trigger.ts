// expo-notifications triggers the notifications shim can fire with setTimeout.
import { isObject } from './fn.js';

/** Milliseconds until the trigger fires, or null when it repeats or can't be worked out. */
export function triggerDelay(trigger: unknown, now = Date.now()): number | null {
  if (trigger === null || trigger === undefined) return 0;
  if (typeof trigger === 'number') return trigger * 1000; // legacy: seconds
  if (trigger instanceof Date) return trigger.getTime() - now;
  if (!isObject(trigger) || trigger.repeats === true) return null;
  const type = trigger.type;
  if ((type === undefined || type === 'timeInterval') && typeof trigger.seconds === 'number') {
    return trigger.seconds * 1000;
  }
  if (type === undefined || type === 'date') {
    const date = trigger.date;
    if (date instanceof Date) return date.getTime() - now;
    if (typeof date === 'number') return date - now;
  }
  return null;
}
