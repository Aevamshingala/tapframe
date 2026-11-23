import { describe, expect, it } from 'vitest';
import {
  BridgeMessage,
  BridgeReply,
  MESSAGE_TYPES,
  NetworkMissMessage,
  ReplyPayloads,
  SessionId,
  TIMEOUT_REPLIES,
  parseBridgeData,
  type MessageType,
} from './bridge.js';
import { minimalManifest } from './fixtures.test-helpers.js';

const env = (type: string, payload: unknown, extra: Record<string, unknown> = {}) => ({
  tapframe: 1,
  type,
  id: 'abc123',
  payload,
  ...extra,
});

/** One valid payload per message type in the spec's bridge table. */
const valid: Record<MessageType, unknown> = {
  'runtime.ready': { runtimeVersion: '0.0.0' },
  'runtime.load': {
    file: new ArrayBuffer(8),
    sessionId: 'sess_0123456789abcdef',
    device: 'pixel-8',
    platformLook: 'android',
  },
  'runtime.loaded': { manifest: minimalManifest() },
  'runtime.error': { code: 'integrity', message: 'Hash mismatch' },
  'runtime.connect': { camera: true },
  'runtime.close': {},
  'app.started': { path: '/' },
  'app.route': { path: '/details' },
  'system.back': {},
  'system.navigate': { path: '/details' },
  'system.reset': {},
  'haptics.impact': { style: 'medium' },
  'haptics.notify': { type: 'success' },
  'notification.show': { title: 'Hi', body: 'There' },
  'share.open': { text: 'Look' },
  'purchase.sheet': { productId: 'pro', title: 'Pro', price: '$4.99' },
  'biometric.prompt': { reason: 'Unlock' },
  'camera.capture': { source: 'camera' },
  'toast.show': { text: 'Not available in this demo' },
  'location.icon': { active: true },
  'analytics.event': { name: 'app.error', props: { message: 'x' } },
};

/** One invalid payload per message type. */
const invalid: Record<MessageType, unknown> = {
  'runtime.ready': {},
  'runtime.load': {
    file: 'not-a-buffer',
    sessionId: 'sess_0123456789abcdef',
    device: 'pixel-8',
    platformLook: 'android',
  },
  'runtime.loaded': { manifest: { format: 2 } },
  'runtime.error': { code: 'integrity' },
  'runtime.connect': { camera: 'yes' },
  'runtime.close': null,
  'app.started': {},
  'app.route': { path: 5 },
  'system.back': null,
  'system.navigate': {},
  'system.reset': 'x',
  'haptics.impact': { style: 'huge' },
  'haptics.notify': { type: 'info' },
  'notification.show': { title: 'Hi' },
  'share.open': { url: 5 },
  'purchase.sheet': { productId: 'pro', title: 'Pro' },
  'biometric.prompt': {},
  'camera.capture': { source: 'scanner' },
  'toast.show': {},
  'location.icon': { active: 'yes' },
  'analytics.event': { props: {} },
};

describe('BridgeMessage', () => {
  it('covers exactly the 21 message types in the spec table', () => {
    expect(MESSAGE_TYPES).toHaveLength(21);
  });

  it.each(MESSAGE_TYPES)('accepts a valid %s envelope', (type) => {
    expect(BridgeMessage.safeParse(env(type, valid[type])).success).toBe(true);
  });

  it.each(MESSAGE_TYPES)('rejects an invalid %s payload', (type) => {
    expect(BridgeMessage.safeParse(env(type, invalid[type])).success).toBe(false);
  });

  it('accepts runtime.load with the optional startPath (C10)', () => {
    const p = { ...(valid['runtime.load'] as object), startPath: '/details' };
    expect(BridgeMessage.safeParse(env('runtime.load', p)).success).toBe(true);
  });

  it('applies manifest defaults inside runtime.loaded', () => {
    const r = BridgeMessage.parse(env('runtime.loaded', valid['runtime.loaded']));
    expect(r.type === 'runtime.loaded' && r.payload.manifest.seed.networkPolicy).toBe(
      'replay-only',
    );
  });

  it.each([
    ['wrong tapframe version', env('toast.show', { text: 'x' }, { tapframe: 2 })],
    ['missing tapframe', { type: 'toast.show', id: 'a', payload: { text: 'x' } }],
    ['unknown type', env('app.crash', {})],
    ['empty id', env('toast.show', { text: 'x' }, { id: '' })],
    ['missing payload', { tapframe: 1, type: 'toast.show', id: 'a' }],
  ])('rejects %s', (_label, data) => {
    expect(BridgeMessage.safeParse(data).success).toBe(false);
  });
});

describe('BridgeReply', () => {
  const replyTypes = Object.keys(ReplyPayloads) as (keyof typeof ReplyPayloads)[];

  it.each(replyTypes)('accepts the timeout reply for %s', (type) => {
    const data = env(type, TIMEOUT_REPLIES[type], { id: 'r1', replyTo: 'abc123' });
    expect(BridgeReply.safeParse(data).success).toBe(true);
  });

  it('accepts each reply value from the spec', () => {
    const ok = (type: string, payload: unknown) =>
      BridgeReply.safeParse(env(type, payload, { replyTo: 'q1' })).success;
    expect(ok('share.open', { action: 'shared' })).toBe(true);
    expect(ok('share.open', { action: 'dismissed' })).toBe(true);
    expect(ok('purchase.sheet', { result: 'purchased' })).toBe(true);
    expect(ok('purchase.sheet', { result: 'cancelled' })).toBe(true);
    expect(ok('biometric.prompt', { success: true })).toBe(true);
    expect(ok('camera.capture', { ok: true })).toBe(true);
  });

  it('rejects replies without replyTo, with bad payloads, or for types without replies', () => {
    expect(BridgeReply.safeParse(env('share.open', { action: 'shared' })).success).toBe(false);
    expect(
      BridgeReply.safeParse(env('purchase.sheet', { result: 'maybe' }, { replyTo: 'q' })).success,
    ).toBe(false);
    expect(
      BridgeReply.safeParse(env('camera.capture', { ok: false }, { replyTo: 'q' })).success,
    ).toBe(false);
    expect(BridgeReply.safeParse(env('toast.show', {}, { replyTo: 'q' })).success).toBe(false);
  });
});

describe('app.started (M1.4)', () => {
  it('accepts the app boot time, optional, and rejects a non-number', () => {
    expect(BridgeMessage.safeParse(env('app.started', { path: '/' })).success).toBe(true);
    expect(BridgeMessage.safeParse(env('app.started', { path: '/', appBootMs: 412 })).success).toBe(
      true,
    );
    expect(
      BridgeMessage.safeParse(env('app.started', { path: '/', appBootMs: '412' })).success,
    ).toBe(false);
  });
});

describe('parseBridgeData', () => {
  it('classifies messages and replies', () => {
    expect(parseBridgeData(env('toast.show', { text: 'x' }))?.kind).toBe('message');
    expect(parseBridgeData(env('share.open', { action: 'shared' }, { replyTo: 'q' }))?.kind).toBe(
      'reply',
    );
  });

  it.each([null, undefined, 'string', 42, [], {}, { tapframe: 1 }])(
    'returns null for %j',
    (data) => {
      expect(parseBridgeData(data)).toBeNull();
    },
  );
});

describe('NetworkMissMessage', () => {
  it('validates the worker → client message (C11)', () => {
    expect(
      NetworkMissMessage.safeParse({
        tapframe: 1,
        type: 'network.miss',
        payload: { url: 'https://api.fixture.test/hello' },
      }).success,
    ).toBe(true);
    expect(
      NetworkMissMessage.safeParse({ tapframe: 1, type: 'network.miss', payload: {} }).success,
    ).toBe(false);
  });
});

describe('SessionId', () => {
  it.each(['sess_0123456789abcdef', 'A'.repeat(16), 'a-b_c'.repeat(4), 'x'.repeat(128)])(
    'accepts %s',
    (id) => expect(SessionId.safeParse(id).success).toBe(true),
  );

  it.each([
    's1',
    'x'.repeat(15),
    'x'.repeat(129),
    'has space 12345678',
    '../../etc/passwd/xx',
    'files%2F0123456789',
    'abc?__s=0123456789',
  ])('rejects %j', (id) => expect(SessionId.safeParse(id).success).toBe(false));
});
