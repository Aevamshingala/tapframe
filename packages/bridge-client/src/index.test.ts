import {
  REPLY_TIMEOUT_MS as SCHEMA_TIMEOUT,
  TIMEOUT_REPLIES as SCHEMA_REPLIES,
} from '@tapframe/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  emit,
  logOnce,
  platformLook,
  REPLY_TIMEOUT_MS,
  request,
  SAMPLE_PHOTO_URL,
  seedFileUrl,
  seedStorage,
  shimOptions,
  TIMEOUT_REPLIES,
  type ReplyType,
} from './index.js';

const g = globalThis as { __tapframe?: unknown; __tapframe_boot?: unknown };

/** A mocked `window.__tapframe`: every `send` is recorded and answered by hand. */
function mockTapframe(manifest: unknown = null) {
  const calls: { type: string; payload: unknown; answer: (v: unknown) => void }[] = [];
  g.__tapframe = {
    isDemo: true,
    manifest,
    send: (type: string, payload: unknown) =>
      new Promise((answer) => calls.push({ type, payload, answer })),
  };
  return calls;
}

afterEach(() => {
  delete g.__tapframe;
  delete g.__tapframe_boot;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('bridge-client', () => {
  it('agrees with @tapframe/schema on the timeout and timeout replies', () => {
    expect(REPLY_TIMEOUT_MS).toBe(SCHEMA_TIMEOUT);
    expect(REPLY_TIMEOUT_MS).toBe(60_000);
    expect(TIMEOUT_REPLIES).toEqual(SCHEMA_REPLIES);
  });

  it('emits events through __tapframe.send and does nothing without it', () => {
    expect(() => emit('haptics.impact', { style: 'light' })).not.toThrow();
    const calls = mockTapframe();
    emit('haptics.impact', { style: 'light' });
    expect(calls).toMatchObject([{ type: 'haptics.impact', payload: { style: 'light' } }]);
    g.__tapframe = {
      send: () => {
        throw new Error('boom');
      },
    };
    expect(() => emit('toast.show', { text: 'x' })).not.toThrow();
    g.__tapframe = { send: () => Promise.reject(new Error('boom')) };
    expect(() => emit('toast.show', { text: 'x' })).not.toThrow();
  });

  it('resolves each request with its own reply, never by type', async () => {
    const calls = mockTapframe();
    const first = request('share.open', { text: 'a' });
    const second = request('share.open', { text: 'b' });
    expect(calls).toHaveLength(2);
    // client.js matches replies by replyTo (runtime client.test.ts); a reply to another request
    // of the same type must not settle this one.
    calls[1]!.answer({ action: 'shared' });
    await expect(second).resolves.toEqual({ action: 'shared' });
    let settled = false;
    void first.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    calls[0]!.answer({ action: 'dismissed' });
    await expect(first).resolves.toEqual({ action: 'dismissed' });
  });

  it.each(Object.keys(TIMEOUT_REPLIES) as ReplyType[])(
    'resolves %s with its timeout value after 60 s',
    async (type) => {
      vi.useFakeTimers();
      mockTapframe();
      let value: unknown;
      void request(type, {}).then((v) => (value = v));
      await vi.advanceTimersByTimeAsync(REPLY_TIMEOUT_MS - 1);
      expect(value).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(value).toEqual(TIMEOUT_REPLIES[type]);
    },
  );

  it('uses the timeout value at once without a player, on errors and on wrong replies', async () => {
    await expect(request('biometric.prompt', { reason: 'x' })).resolves.toEqual({ success: false });
    g.__tapframe = { send: () => Promise.reject(new Error('boom')) };
    await expect(request('purchase.sheet', {})).resolves.toEqual({ result: 'cancelled' });
    g.__tapframe = {
      send: () => {
        throw new Error('boom');
      },
    };
    await expect(request('camera.capture', {})).resolves.toEqual({ ok: true });
    for (const reply of [undefined, 'shared', { action: 'maybe' }, { result: 'purchased' }]) {
      g.__tapframe = { send: () => Promise.resolve(reply) };
      await expect(request('share.open', {})).resolves.toEqual({ action: 'dismissed' });
    }
  });

  it('returns a fresh timeout value each time', async () => {
    const a = await request('share.open', {});
    (a as { action: string }).action = 'shared';
    await expect(request('share.open', {})).resolves.toEqual({ action: 'dismissed' });
  });

  it('merges the options of every manifest entry using the shim', () => {
    expect(shimOptions('camera')).toEqual({});
    mockTapframe({
      platformLook: 'ios',
      shims: {
        'expo-camera': { shim: 'camera', options: { photo: 'a.jpg' } },
        'expo-image-picker': { shim: 'camera', options: { webcam: true } },
        'expo-location': { shim: 'location', options: { coords: { latitude: 1 } } },
        broken: { shim: 'camera', options: 'nope' },
      },
    });
    expect(shimOptions('camera')).toEqual({ photo: 'a.jpg', webcam: true });
    expect(shimOptions('auth')).toEqual({});
    expect(platformLook()).toBe('ios');
    mockTapframe(null);
    expect(platformLook()).toBe('android');
  });

  it('reads only string seed storage maps from the boot data', () => {
    expect(seedStorage('storage')).toEqual({});
    g.__tapframe_boot = {
      storage: { storage: { a: '1', b: 2 }, secureStorage: { token: 't' } },
    };
    expect(seedStorage('storage')).toEqual({ a: '1' });
    expect(seedStorage('secureStorage')).toEqual({ token: 't' });
  });

  it('builds seed file URLs that stay under /__seed/files/', () => {
    expect(seedFileUrl('photos/cat 1.jpg')).toBe('/__seed/files/photos/cat%201.jpg');
    expect(seedFileUrl('seed/files/a.jpg')).toBe('/__seed/files/a.jpg');
    expect(seedFileUrl('/../../app/index.html')).toBe('/__seed/files/app/index.html');
    expect(SAMPLE_PHOTO_URL).toBe('/__tapframe/samples/photo.jpg');
  });

  it('logs each module.fn once', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    logOnce('expo-haptics', 'impactAsync');
    logOnce('expo-haptics', 'impactAsync');
    logOnce('expo-haptics', 'selectionAsync');
    expect(info.mock.calls).toEqual([
      ['[tapframe] expo-haptics.impactAsync'],
      ['[tapframe] expo-haptics.selectionAsync'],
    ]);
  });
});
