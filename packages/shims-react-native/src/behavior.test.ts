// What each shim does (spec › Shim ids and behavior), with a mocked `window.__tapframe`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNoopModule } from './lib/noop.js';
import { triggerDelay } from './lib/trigger.js';
import type { Element } from './test/react.js';
import { load, mockTapframe, resetGlobals, shim } from './test/setup.js';

type Fn = (...args: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Mod = Record<string, Fn> & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const SAMPLE = '/__tapframe/samples/photo.jpg';

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  resetGlobals();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs `fn` while advancing fake timers until it settles (image-size and reply timeouts). */
async function settle<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

describe('haptics', () => {
  it('tells the player, mapping soft/rigid to the bridge styles', async () => {
    const calls = mockTapframe();
    const h = await load<Mod>('haptics');
    await h.impactAsync(h.ImpactFeedbackStyle.Heavy);
    await h.impactAsync(h.ImpactFeedbackStyle.Soft);
    await h.impactAsync();
    await h.notificationAsync(h.NotificationFeedbackType.Error);
    await h.notificationAsync('bogus');
    await h.selectionAsync();
    expect(calls).toEqual([
      { type: 'haptics.impact', payload: { style: 'heavy' } },
      { type: 'haptics.impact', payload: { style: 'light' } },
      { type: 'haptics.impact', payload: { style: 'medium' } },
      { type: 'haptics.notify', payload: { type: 'error' } },
      { type: 'haptics.notify', payload: { type: 'success' } },
      { type: 'haptics.impact', payload: { style: 'light' } },
    ]);
  });
});

describe('storage', () => {
  it('is seeded from seed/storage.json `storage` and works in memory', async () => {
    mockTapframe({ storage: { storage: { a: '1', user: '{"name":"Ann","prefs":{"x":1}}' } } });
    const { default: s, useAsyncStorage } = await load<Mod>('storage');
    expect(await s.getItem('a')).toBe('1');
    expect(await s.getItem('missing')).toBeNull();
    await s.setItem('b', 2);
    await s.mergeItem('user', '{"prefs":{"y":2}}');
    expect(JSON.parse(await s.getItem('user'))).toEqual({ name: 'Ann', prefs: { x: 1, y: 2 } });
    expect(await s.multiGet(['a', 'b', 'c'])).toEqual([
      ['a', '1'],
      ['b', '2'],
      ['c', null],
    ]);
    await s.multiSet([
      ['c', '3'],
      ['d', '4'],
    ]);
    await s.multiRemove(['a', 'd']);
    expect(await s.getAllKeys()).toEqual(['user', 'b', 'c']);
    const cb = vi.fn();
    await s.getItem('c', cb);
    expect(cb).toHaveBeenCalledWith(null, '3');
    const item = useAsyncStorage('k');
    await item.setItem('v');
    expect(await item.getItem()).toBe('v');
    await s.clear();
    expect(await s.getAllKeys()).toEqual([]);
  });

  it('secure-storage has its own namespace, seeded from `secureStorage`', async () => {
    mockTapframe({ storage: { storage: { token: 'plain' }, secureStorage: { token: 'secret' } } });
    const secure = await load<Mod>('secure-storage');
    expect(await secure.getItemAsync('token')).toBe('secret');
    await secure.setItemAsync('pin', '1234', { keychainAccessible: secure.WHEN_UNLOCKED });
    expect(secure.getItem('pin')).toBe('1234');
    await secure.deleteItemAsync('pin');
    expect(await secure.getItemAsync('pin')).toBeNull();
  });
});

describe('notifications', () => {
  it('fires a scheduled notification after its delay: player banner and received listeners', async () => {
    vi.useFakeTimers();
    const calls = mockTapframe();
    const n = await load<Mod>('notifications');
    const received = vi.fn();
    n.addNotificationReceivedListener(received);
    const id = await n.scheduleNotificationAsync({
      content: { title: 'Hi', body: 'There' },
      trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
    });
    expect(await n.getAllScheduledNotificationsAsync()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4999);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual([{ type: 'notification.show', payload: { title: 'Hi', body: 'There' } }]);
    expect(received.mock.calls[0]![0]).toMatchObject({ request: { identifier: id } });
  });

  it('cancels, and skips repeating triggers', async () => {
    vi.useFakeTimers();
    const calls = mockTapframe();
    const n = await load<Mod>('notifications');
    const id = await n.scheduleNotificationAsync({
      content: { title: 'A' },
      trigger: { seconds: 1 },
    });
    await n.cancelScheduledNotificationAsync(id);
    await n.scheduleNotificationAsync({
      content: { title: 'B' },
      trigger: { seconds: 1, repeats: true },
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toEqual([]);
  });

  it('grants permissions and returns the fake push token', async () => {
    const n = await load<Mod>('notifications');
    expect(await n.requestPermissionsAsync()).toMatchObject({ status: 'granted', granted: true });
    expect(await n.getExpoPushTokenAsync({ projectId: 'p' })).toEqual({
      type: 'expo',
      data: 'ExponentPushToken[tapframe]',
    });
  });

  it('works out trigger delays', () => {
    const now = 1_000_000;
    expect(triggerDelay(null, now)).toBe(0);
    expect(triggerDelay(3, now)).toBe(3000);
    expect(triggerDelay({ seconds: 2 }, now)).toBe(2000);
    expect(triggerDelay({ type: 'date', date: now + 500 }, now)).toBe(500);
    expect(triggerDelay(new Date(now + 700), now)).toBe(700);
    expect(triggerDelay({ type: 'daily', hour: 9, minute: 0 }, now)).toBeNull();
    expect(triggerDelay({ seconds: 60, repeats: true }, now)).toBeNull();
  });
});

describe('location', () => {
  it('returns the default coords, or options.coords', async () => {
    // Fake timers: a one-off read turns the location icon off 2 s later; with real timers that
    // event could land in a later test's mocked player (seen under load, M1.11).
    vi.useFakeTimers();
    let l = await load<Mod>('location');
    expect((await l.getCurrentPositionAsync()).coords).toMatchObject({
      latitude: 51.5072,
      longitude: -0.1276,
    });
    mockTapframe({
      manifest: {
        shims: {
          'expo-location': shim('location', { coords: { latitude: 40.7, longitude: -74 } }),
        },
      },
    });
    l = await load<Mod>('location');
    expect((await l.getLastKnownPositionAsync()).coords).toMatchObject({
      latitude: 40.7,
      longitude: -74,
    });
    expect(await l.requestForegroundPermissionsAsync()).toMatchObject({ granted: true });
  });

  it('watchPositionAsync emits once; the location icon shows while watching', async () => {
    vi.useFakeTimers();
    const calls = mockTapframe();
    const l = await load<Mod>('location');
    const cb = vi.fn();
    const sub = await l.watchPositionAsync({ accuracy: l.Accuracy.High }, cb);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([{ type: 'location.icon', payload: { active: true } }]);
    sub.remove();
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.at(-1)).toEqual({ type: 'location.icon', payload: { active: false } });
  });
});

describe('share', () => {
  it('opens the player share sheet and resolves after the reply', async () => {
    const calls = mockTapframe({ replies: { 'share.open': { action: 'shared' } } });
    const s = await load<Mod>('share');
    expect(await s.isAvailableAsync()).toBe(true);
    await expect(
      s.shareAsync('https://example.com/a.png', { dialogTitle: 'Send' }),
    ).resolves.toBeUndefined();
    expect(calls).toEqual([
      { type: 'share.open', payload: { url: 'https://example.com/a.png', title: 'Send' } },
    ]);
  });
});

describe('purchases', () => {
  const manifest = {
    shims: {
      'react-native-iap': shim('purchases', {
        products: [
          { id: 'pro', title: 'Pro', price: '£4.99' },
          { id: 'coins' },
          { title: 'no id' },
        ],
      }),
    },
  };

  it('lists products from options and completes a purchase per the sheet', async () => {
    const calls = mockTapframe({
      manifest,
      replies: { 'purchase.sheet': { result: 'purchased' } },
    });
    const iap = await load<Mod>('purchases');
    expect(await iap.initConnection()).toBe(true);
    const products = await iap.getProducts({ skus: ['pro', 'other'] });
    expect(products).toEqual([
      expect.objectContaining({ productId: 'pro', title: 'Pro', localizedPrice: '£4.99' }),
    ]);
    const updated = vi.fn();
    iap.purchaseUpdatedListener(updated);
    const purchase = await iap.requestPurchase({ sku: 'pro' });
    expect(calls).toEqual([
      { type: 'purchase.sheet', payload: { productId: 'pro', title: 'Pro', price: '£4.99' } },
    ]);
    expect(purchase).toMatchObject({ productId: 'pro' });
    expect(updated).toHaveBeenCalledWith(purchase);
    expect(await iap.finishTransaction({ purchase })).toBe(true);
    expect(await iap.getAvailablePurchases()).toEqual([purchase]);
    await iap.requestPurchase({ skus: ['coins'] });
    expect(calls[1]).toEqual({
      type: 'purchase.sheet',
      payload: { productId: 'coins', title: 'coins', price: '' },
    });
  });

  it('a cancelled sheet goes to the error listeners and resolves undefined', async () => {
    mockTapframe({ manifest, replies: { 'purchase.sheet': { result: 'cancelled' } } });
    const iap = await load<Mod>('purchases');
    const failed = vi.fn();
    iap.purchaseErrorListener(failed);
    await expect(iap.requestPurchase({ sku: 'pro' })).resolves.toBeUndefined();
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ code: iap.ErrorCode.E_USER_CANCELLED }),
    );
    expect(await iap.getAvailablePurchases()).toEqual([]);
  });

  it('no reply in 60 s counts as cancelled', async () => {
    vi.useFakeTimers();
    mockTapframe({ manifest });
    const iap = await load<Mod>('purchases');
    const failed = vi.fn();
    iap.purchaseErrorListener(failed);
    let done = false;
    void iap.requestPurchase({ sku: 'pro' }).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(59_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(failed).toHaveBeenCalledTimes(1);
  });
});

describe('auth', () => {
  it('signs in as the default user, in both response shapes', async () => {
    const { GoogleSignin, isSuccessResponse } = await load<Mod>('auth');
    expect(GoogleSignin.getCurrentUser()).toBeNull();
    GoogleSignin.configure({ webClientId: 'x' });
    const r = await GoogleSignin.signIn();
    expect(isSuccessResponse(r)).toBe(true);
    expect(r.data.user).toMatchObject({ id: 'demo', name: 'Demo User', email: 'demo@example.com' });
    expect(r.user).toEqual(r.data.user); // pre-v13 apps
    expect(GoogleSignin.getCurrentUser()?.user.email).toBe('demo@example.com');
    expect(await GoogleSignin.signOut()).toBeNull();
    expect(GoogleSignin.getCurrentUser()).toBeNull();
    expect((await GoogleSignin.signInSilently()).type).toBe('noSavedCredentialFound');
  });

  it('uses options.user, and renders a plain sign-in button', async () => {
    mockTapframe({
      manifest: {
        shims: {
          '@react-native-google-signin/google-signin': shim('auth', {
            user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
          }),
        },
      },
    });
    const { GoogleSignin, GoogleSigninButton } = await load<Mod>('auth');
    const r = await GoogleSignin.signIn();
    expect(r.data.user).toMatchObject({ id: 'u1', givenName: 'Ada', familyName: 'Lovelace' });
    const onPress = vi.fn();
    const el = GoogleSigninButton({ onPress }) as Element;
    expect(el).toMatchObject({ type: 'Pressable', props: { onPress } });
    expect(GoogleSigninButton.Size.Wide).toBe(1);
  });
});

describe('media-library', () => {
  it('downloads the file and shows a toast; file: URIs only get the toast', async () => {
    const calls = mockTapframe();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const ml = await load<Mod>('media-library');
    await ml.saveToLibraryAsync('https://example.com/pics/cat%201.jpg');
    expect(click).toHaveBeenCalledTimes(1);
    const a = click.mock.contexts[0] as HTMLAnchorElement;
    expect(a.download).toBe('cat 1.jpg');
    await ml.saveToLibraryAsync('file:///demo/documents/x.jpg');
    await ml.saveToLibraryAsync('javascript:alert(1)');
    expect(click).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(
      Array(3).fill({ type: 'toast.show', payload: { text: 'Saved to Photos' } }),
    );
    expect(await ml.createAssetAsync('data:image/png;base64,AA==')).toMatchObject({
      filename: 'photo.jpg',
    });
  });
});

describe('biometrics', () => {
  it('shows the prompt and resolves per the reply', async () => {
    let calls = mockTapframe({ replies: { 'biometric.prompt': { success: true } } });
    let b = await load<Mod>('biometrics');
    expect(await b.authenticateAsync({ promptMessage: 'Unlock' })).toEqual({ success: true });
    expect(calls).toEqual([{ type: 'biometric.prompt', payload: { reason: 'Unlock' } }]);
    expect(await b.supportedAuthenticationTypesAsync()).toEqual([b.AuthenticationType.FINGERPRINT]);

    calls = mockTapframe({
      manifest: { platformLook: 'ios' },
      replies: { 'biometric.prompt': { success: false } },
    });
    b = await load<Mod>('biometrics');
    expect(await b.authenticateAsync()).toEqual({ success: false, error: 'user_cancel' });
    expect(calls[0]!.payload).toEqual({ reason: 'Authenticate' });
    expect(await b.supportedAuthenticationTypesAsync()).toEqual([
      b.AuthenticationType.FACIAL_RECOGNITION,
    ]);
  });
});

describe('filesystem', () => {
  it('reads and writes an in-memory tree', async () => {
    const fs = await load<Mod>('filesystem');
    const doc = fs.documentDirectory as string;
    await fs.writeAsStringAsync(`${doc}notes/a.txt`, 'héllo');
    expect(await fs.readAsStringAsync(`${doc}notes/a.txt`)).toBe('héllo');
    expect(
      await fs.readAsStringAsync(`${doc}notes/./b/../a.txt`, { encoding: fs.EncodingType.Base64 }),
    ).toBe(btoa(String.fromCharCode(...new TextEncoder().encode('héllo'))));
    await fs.writeAsStringAsync(`${doc}bin`, btoa('\x00\x01'), { encoding: 'base64' });
    expect(await fs.getInfoAsync(`${doc}bin`)).toMatchObject({
      exists: true,
      isDirectory: false,
      size: 2,
    });
    expect(await fs.getInfoAsync(`${doc}notes`)).toMatchObject({ exists: true, isDirectory: true });
    await fs.makeDirectoryAsync(`${doc}empty`, { intermediates: true });
    expect((await fs.readDirectoryAsync(doc)).sort()).toEqual(['bin', 'empty', 'notes']);
    await fs.copyAsync({ from: `${doc}notes/a.txt`, to: `${fs.cacheDirectory}a.txt` });
    await fs.moveAsync({ from: `${doc}bin`, to: `${doc}bin2` });
    expect(await fs.readDirectoryAsync(fs.cacheDirectory)).toEqual(['a.txt']);
    await fs.deleteAsync(`${doc}notes`);
    expect(await fs.getInfoAsync(`${doc}notes/a.txt`)).toMatchObject({ exists: false });
    expect((await fs.readDirectoryAsync(doc)).sort()).toEqual(['bin2', 'empty']);
  });

  it('reads seed files from /__seed/files/ on first use, and nothing outside /demo/', async () => {
    const fetch = vi.fn(async (url: string) =>
      url === '/__seed/files/data/list.json'
        ? new Response('[1,2]')
        : new Response('', { status: 404 }),
    );
    vi.stubGlobal('fetch', fetch);
    const fs = await load<Mod>('filesystem');
    const uri = `${fs.documentDirectory}data/list.json`;
    expect(await fs.readAsStringAsync(uri)).toBe('[1,2]');
    expect(await fs.readAsStringAsync(uri)).toBe('[1,2]');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await fs.getInfoAsync(`${fs.documentDirectory}none.txt`)).toMatchObject({
      exists: false,
    });
    expect(await fs.readAsStringAsync('file:///etc/passwd')).toBe('');
    expect(await fs.readAsStringAsync(`${fs.documentDirectory}../../../etc/passwd`)).toBe('');
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      '/__seed/files/data/list.json',
      '/__seed/files/none.txt',
    ]);
  });
});

describe('camera', () => {
  it('image picker: tells the player, returns the sample photo', async () => {
    vi.useFakeTimers();
    const calls = mockTapframe({ replies: { 'camera.capture': { ok: true } } });
    const picker = await load<Mod>('camera');
    const shot: Mod = await settle(picker.launchCameraAsync({ quality: 1 }));
    expect(shot).toMatchObject({
      canceled: false,
      assets: [{ uri: SAMPLE, width: 1080, height: 1440, type: 'image', mimeType: 'image/jpeg' }],
    });
    const picked: Mod = await settle(picker.launchImageLibraryAsync());
    expect(picked.assets[0].uri).toBe(SAMPLE);
    expect(calls).toEqual([
      { type: 'camera.capture', payload: { source: 'camera' } },
      { type: 'camera.capture', payload: { source: 'library' } },
    ]);
    const [perm, request] = picker.useCameraPermissions();
    expect(perm.granted).toBe(true);
    expect(await request()).toMatchObject({ status: 'granted' });
  });

  it('uses options.photo from seed/files/', async () => {
    vi.useFakeTimers();
    mockTapframe({
      manifest: { shims: { 'expo-image-picker': shim('camera', { photo: 'photos/dog.jpg' }) } },
      replies: { 'camera.capture': { ok: true } },
    });
    const picker = await load<Mod>('camera');
    const shot: Mod = await settle(picker.launchCameraAsync());
    expect(shot.assets[0].uri).toBe('/__seed/files/photos/dog.jpg');
  });

  it('CameraView shows the sample photo; its ref takes a picture', async () => {
    vi.useFakeTimers();
    const calls = mockTapframe({ replies: { 'camera.capture': { ok: true } } });
    const { CameraView } = await load<Mod>('camera');
    const ref: { current: any } = { current: null }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const onCameraReady = vi.fn();
    const el = CameraView.render(
      { style: { flex: 1 }, onCameraReady, children: 'overlay' },
      ref,
    ) as Element;
    expect(el.type).toBe('View');
    const [preview, children] = el.props.children as [Element, unknown];
    expect(preview).toMatchObject({ type: 'Image', props: { source: { uri: SAMPLE } } });
    expect(children).toBe('overlay');
    // The shim's own (fresh) instance of the react fake holds its effects.
    const react = (await import('react')) as unknown as typeof import('./test/react.js');
    for (const effect of react.effects) effect();
    expect(onCameraReady).toHaveBeenCalled();
    const photo = await settle(ref.current.takePictureAsync());
    expect(photo).toMatchObject({ uri: SAMPLE, format: 'jpg' });
    expect(calls).toEqual([{ type: 'camera.capture', payload: { source: 'camera' } }]);
  });

  it('with options.webcam: a live <video> preview, and the sample photo when the webcam fails', async () => {
    vi.useFakeTimers();
    mockTapframe({
      manifest: { shims: { 'expo-camera': shim('camera', { webcam: true }) } },
      replies: { 'camera.capture': { ok: true } },
    });
    const getUserMedia = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } });
    const { CameraView, launchCameraAsync } = await load<Mod>('camera');
    const el = CameraView.render({}, null) as Element;
    expect((el.props.children as Element[])[0]!.type).toBe('video');
    const shot: Mod = await settle(launchCameraAsync());
    expect(getUserMedia).toHaveBeenCalled();
    expect(shot.assets[0].uri).toBe(SAMPLE);
  });
});

describe('noop', () => {
  it('every export is a function; *Async ones resolve undefined', async () => {
    const info = vi.mocked(console.info);
    const m = createNoopModule() as Mod;
    expect(m.anything()).toBeUndefined();
    await expect(m.fetchThingAsync()).resolves.toBeUndefined();
    expect(m.anything).toBe(m.anything);
    expect(m.Banner({})).toBeUndefined(); // used as a component, renders nothing
    m.anything();
    expect(info.mock.calls).toEqual([
      ['[tapframe] noop.anything'],
      ['[tapframe] noop.fetchThingAsync'],
      ['[tapframe] noop.Banner'],
    ]);
  });

  it('works with default, namespace and await import()', async () => {
    const m = createNoopModule() as Mod;
    expect(m.__esModule).toBe(true);
    expect(m.default).toBe(m);
    expect((m as unknown as Fn)()).toBeUndefined();
    expect(m.then).toBeUndefined();
    expect(m.defaultProps).toBeUndefined();
    expect(m.$$typeof).toBeUndefined();
    expect(typeof String(m)).toBe('string');
    expect(await Promise.resolve(m)).toBe(m);
  });
});
