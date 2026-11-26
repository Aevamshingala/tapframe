// `notifications` shim → expo-notifications: permissions granted, push token
// `ExponentPushToken[tapframe]`, and scheduled notifications fire after their delay with setTimeout:
// the player shows them (`notification.show`) and received listeners are called. Repeating and
// calendar triggers aren't fired.
import { emit } from '@tapframe/bridge-client';
import { asyncFn, isObject, notify, str, subscription, syncFn } from '../lib/fn.js';
import { permissionFn } from '../lib/permissions.js';
import { triggerDelay } from '../lib/trigger.js';

const MODULE = 'expo-notifications';
const PUSH_TOKEN = 'ExponentPushToken[tapframe]';
/** setTimeout's largest delay; longer triggers never fire within a session anyway. */
const MAX_DELAY_MS = 2_147_483_647;

export { PermissionStatus } from '../lib/permissions.js';

export const AndroidImportance = {
  UNKNOWN: 0,
  UNSPECIFIED: 1,
  NONE: 2,
  MIN: 3,
  LOW: 4,
  DEFAULT: 5,
  HIGH: 6,
  MAX: 7,
} as const;

export const SchedulableTriggerInputTypes = {
  CALENDAR: 'calendar',
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
  DATE: 'date',
  TIME_INTERVAL: 'timeInterval',
} as const;

type Content = { title?: string | null; body?: string | null; [k: string]: unknown };
type Request = { identifier: string; content: Content; trigger: unknown };
type Notification = { date: number; request: Request };
type Listener = (value: unknown) => void;

const scheduled = new Map<string, { request: Request; timer: ReturnType<typeof setTimeout> }>();
const received = new Set<Listener>();
const responses = new Set<Listener>();
let nextId = 1;
let badge = 0;

function fire(id: string) {
  const entry = scheduled.get(id);
  if (!entry) return;
  scheduled.delete(id);
  const { content } = entry.request;
  emit('notification.show', { title: str(content.title), body: str(content.body) });
  const notification: Notification = { date: Date.now(), request: entry.request };
  notify(received, notification);
}

export const scheduleNotificationAsync = asyncFn(
  MODULE,
  'scheduleNotificationAsync',
  (request: { identifier?: string; content?: Content; trigger?: unknown }) => {
    const r = isObject(request) ? request : {};
    const identifier = str(r.identifier) || `tapframe-${nextId++}`;
    const content: Content = isObject(r.content) ? (r.content as Content) : {};
    const delay = triggerDelay(r.trigger);
    const req: Request = { identifier, content, trigger: r.trigger ?? null };
    cancel(identifier);
    if (delay !== null && delay <= MAX_DELAY_MS) {
      scheduled.set(identifier, {
        request: req,
        timer: setTimeout(() => fire(identifier), Math.max(0, delay)),
      });
    }
    return identifier;
  },
  () => '',
);

function cancel(id: unknown) {
  const entry = scheduled.get(String(id));
  if (entry) clearTimeout(entry.timer);
  scheduled.delete(String(id));
}

export const cancelScheduledNotificationAsync = asyncFn(
  MODULE,
  'cancelScheduledNotificationAsync',
  (identifier: string) => cancel(identifier),
  () => undefined,
);

export const cancelAllScheduledNotificationsAsync = asyncFn(
  MODULE,
  'cancelAllScheduledNotificationsAsync',
  () => {
    for (const id of [...scheduled.keys()]) cancel(id);
  },
  () => undefined,
);

export const getAllScheduledNotificationsAsync = asyncFn(
  MODULE,
  'getAllScheduledNotificationsAsync',
  () => [...scheduled.values()].map((e) => e.request),
  () => [],
);

export const dismissAllNotificationsAsync = asyncFn(
  MODULE,
  'dismissAllNotificationsAsync',
  () => undefined,
  () => undefined,
);

export const getPermissionsAsync = permissionFn(MODULE, 'getPermissionsAsync');
export const requestPermissionsAsync = permissionFn(MODULE, 'requestPermissionsAsync');

export const getExpoPushTokenAsync = asyncFn(
  MODULE,
  'getExpoPushTokenAsync',
  () => ({ type: 'expo' as const, data: PUSH_TOKEN }),
  () => ({ type: 'expo' as const, data: PUSH_TOKEN }),
);

export const getDevicePushTokenAsync = asyncFn(
  MODULE,
  'getDevicePushTokenAsync',
  () => ({ type: 'web' as const, data: PUSH_TOKEN }),
  () => ({ type: 'web' as const, data: PUSH_TOKEN }),
);

export const setNotificationHandler = syncFn(
  MODULE,
  'setNotificationHandler',
  () => undefined,
  () => undefined,
);

export const setNotificationChannelAsync = asyncFn(
  MODULE,
  'setNotificationChannelAsync',
  () => null,
  () => null,
);

export const getBadgeCountAsync = asyncFn(
  MODULE,
  'getBadgeCountAsync',
  () => badge,
  () => 0,
);

export const setBadgeCountAsync = asyncFn(
  MODULE,
  'setBadgeCountAsync',
  (count: number) => {
    badge = Number(count) || 0;
    return true;
  },
  () => true,
);

export const addNotificationReceivedListener = syncFn(
  MODULE,
  'addNotificationReceivedListener',
  (listener: Listener) => subscription(received, listener),
  () => ({ remove() {} }),
);

/** The player's banner has no tap-back message, so responses never arrive. */
export const addNotificationResponseReceivedListener = syncFn(
  MODULE,
  'addNotificationResponseReceivedListener',
  (listener: Listener) => subscription(responses, listener),
  () => ({ remove() {} }),
);

export const removeNotificationSubscription = syncFn(
  MODULE,
  'removeNotificationSubscription',
  (sub: { remove?: () => void }) => sub?.remove?.(),
  () => undefined,
);

export const getLastNotificationResponseAsync = asyncFn(
  MODULE,
  'getLastNotificationResponseAsync',
  () => null,
  () => null,
);

export const useLastNotificationResponse = syncFn(
  MODULE,
  'useLastNotificationResponse',
  () => null,
  () => null,
);
