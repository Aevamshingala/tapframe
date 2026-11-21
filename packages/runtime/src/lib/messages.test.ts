import { MessagePayloads } from '@tapframe/schema';
import { describe, expect, it } from 'vitest';
import { envelope, isStartPath, newId, parseLoadRequest, startUrl } from './messages.js';

const ORIGIN = 'http://localhost:4281';
const SID = 'sess_0123456789abcdef';
const load = (payload: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  tapframe: 1,
  type: 'runtime.load',
  id: 'm1',
  payload,
  ...extra,
});
const good = () => ({
  file: new ArrayBuffer(4),
  sessionId: SID,
  device: 'pixel-8',
  platformLook: 'android',
});

describe('parseLoadRequest', () => {
  it('accepts a valid runtime.load', () => {
    expect(parseLoadRequest(load({ ...good(), startPath: '/home' }))).toMatchObject({
      id: 'm1',
      sessionId: SID,
      startPath: '/home',
    });
  });

  it.each([
    ['another type', { ...load(good()), type: 'runtime.ready' }],
    ['no tapframe marker', { ...load(good()), tapframe: 2 }],
    ['a reply', load(good(), { replyTo: 'x' })],
    ['no id', { ...load(good()), id: '' }],
    ['a string', 'runtime.load'],
    ['null', null],
  ])('ignores %s', (_l, data) => {
    expect(parseLoadRequest(data)).toBeNull();
  });

  const payloads: [string, Record<string, unknown>][] = [
    ['file as string', { ...good(), file: 'x' }],
    ['file as Uint8Array', { ...good(), file: new Uint8Array(4) }],
    ['short session id', { ...good(), sessionId: 's1' }],
    ['session id with slash', { ...good(), sessionId: 'a/b0123456789abcdef' }],
    ['no device', { ...good(), device: undefined }],
    ['bad platformLook', { ...good(), platformLook: 'web' }],
    ['startPath without slash', { ...good(), startPath: 'home' }],
    ['protocol-relative startPath', { ...good(), startPath: '//evil.test/x' }],
    ['startPath with backslash', { ...good(), startPath: '/\\evil.test' }],
  ];

  it.each(payloads)('rejects %s with an error', (_l, payload) => {
    expect(parseLoadRequest(load(payload))).toHaveProperty('error');
  });

  it('agrees with the schema on every payload it accepts or rejects', () => {
    const schema = MessagePayloads['runtime.load'];
    for (const [, payload] of [['good', good()] as const, ...payloads]) {
      const ours = parseLoadRequest(load(payload as Record<string, unknown>));
      const accepted = ours !== null && !('error' in ours);
      // We may be stricter than the schema about startPath (open-redirect guard), never looser.
      if (accepted) expect(schema.safeParse(payload).success).toBe(true);
      if (!schema.safeParse(payload).success) expect(accepted).toBe(false);
    }
  });
});

describe('startUrl', () => {
  it('builds /app + startPath with __s', () => {
    expect(startUrl(ORIGIN, '/', SID)).toBe(`${ORIGIN}/app/?__s=${SID}`);
    expect(startUrl(ORIGIN, '/details/3', SID)).toBe(`${ORIGIN}/app/details/3?__s=${SID}`);
  });

  it('keeps an existing query and replaces a fragment-safe __s', () => {
    expect(startUrl(ORIGIN, '/list?tab=2', SID)).toBe(`${ORIGIN}/app/list?tab=2&__s=${SID}`);
    expect(startUrl(ORIGIN, '/x?__s=forged', SID)).toBe(`${ORIGIN}/app/x?__s=${SID}`);
  });

  it.each(['//evil.test', '/\\evil.test', 'https://evil.test', '/../runtime.html', ''])(
    'never leaves the runtime origin or /app (%j)',
    (path) => {
      const url = new URL(startUrl(ORIGIN, path, SID));
      expect(url.origin).toBe(ORIGIN);
      expect(url.pathname === '/app' || url.pathname.startsWith('/app/')).toBe(true);
    },
  );
});

describe('envelopes', () => {
  it('have the bridge shape and a fresh random id', () => {
    const a = envelope('runtime.ready', { runtimeVersion: '0.0.0' });
    expect(a).toMatchObject({
      tapframe: 1,
      type: 'runtime.ready',
      payload: { runtimeVersion: '0.0.0' },
    });
    expect(a.id).toMatch(/^[0-9a-f]{24}$/);
    expect(newId()).not.toBe(newId());
  });

  it('isStartPath rejects control characters', () => {
    expect(isStartPath('/a\nb')).toBe(false);
    expect(isStartPath('/a b')).toBe(true);
  });
});
