import { devices } from '@tapframe/devices';
import { MessagePayloads } from '@tapframe/schema';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RUNTIME_ORIGIN,
  isAppPath,
  isLocalOrigin,
  parseAutoplay,
  parseColor,
  parseControls,
  parseNav,
  parseRuntimeOrigin,
  parseScale,
  parseSrc,
  parseTheme,
  resolveDevice,
} from './attributes.js';
import {
  acceptMessage,
  envelope,
  manifestInfo,
  newSessionId,
  parseIncoming,
  PAYLOAD_CHECKS,
  replyTo,
} from './bridge.js';
import { formatClock, msToNextMinute } from './clock.js';
import { ERRORS, PlayerError, toErrorCode } from './errors.js';
import { computeScale, layout } from './geometry.js';
import { fetchFile, MAX_FILE_BYTES } from './load.js';
import { nextState, type State, type Transition } from './state.js';

// ---------- attributes ----------

describe('attribute parsing', () => {
  it('autoplay, theme, color: documented values, case-insensitive, default otherwise', () => {
    expect([
      parseAutoplay(null),
      parseAutoplay('VISIBLE'),
      parseAutoplay('off'),
      parseAutoplay('x'),
    ]).toEqual(['click', 'visible', 'off', 'click']);
    expect([parseTheme(null), parseTheme('dark'), parseTheme('nope')]).toEqual([
      'auto',
      'dark',
      'auto',
    ]);
    expect([parseColor(null), parseColor('silver'), parseColor('blue'), parseColor('red')]).toEqual(
      ['black', 'silver', 'blue', 'black'],
    );
  });

  it('nav: gesture (default) or three-button (M1.5-a)', () => {
    expect([
      parseNav(null),
      parseNav('three-button'),
      parseNav(' Three-Button '),
      parseNav('3-button'),
    ]).toEqual(['gesture', 'three-button', 'three-button', 'gesture']);
  });

  it('controls: default restart,back; order kept; unknown and duplicates dropped; empty = none', () => {
    expect(parseControls(null)).toEqual(['restart', 'back']);
    expect(parseControls('fullscreen, ROTATE,rotate,bogus,device')).toEqual([
      'fullscreen',
      'rotate',
      'device',
    ]);
    expect(parseControls('')).toEqual([]);
  });

  it('scale: fit or a number between 0.1 and 4', () => {
    expect([parseScale(null), parseScale('fit'), parseScale('0.5'), parseScale('2')]).toEqual([
      'fit',
      'fit',
      0.5,
      2,
    ]);
    for (const bad of ['0', '-1', '5', 'abc', 'Infinity', '']) expect(parseScale(bad)).toBe('fit');
  });

  it('device: attribute, then manifest device, then pixel-8; none allowed', () => {
    expect(resolveDevice('iphone-16')).toBe('iphone-16');
    expect(resolveDevice('none', 'iphone-16')).toBe('none');
    expect(resolveDevice(null, 'galaxy-s24')).toBe('galaxy-s24');
    expect(resolveDevice('bogus', 'nope')).toBe('pixel-8');
    expect(resolveDevice('__proto__')).toBe('pixel-8');
    expect(resolveDevice('toString')).toBe('pixel-8');
  });

  it('runtime-origin: default when absent, origin of an http(s) URL, null otherwise', () => {
    expect(parseRuntimeOrigin(null)).toBe(DEFAULT_RUNTIME_ORIGIN);
    expect(parseRuntimeOrigin('http://localhost:4281/some/path?x')).toBe('http://localhost:4281');
    for (const bad of ['javascript:alert(1)', 'file:///x', 'not a url', 'data:text/html,x'])
      expect(parseRuntimeOrigin(bad)).toBeNull();
    expect([
      isLocalOrigin('http://localhost:4281'),
      isLocalOrigin('http://127.0.0.1:1'),
      isLocalOrigin('https://run.tapframe.dev'),
    ]).toEqual([true, true, false]);
  });

  it('src: URL resolved against the page, hosted id, or invalid', () => {
    const base = 'http://localhost:4280/demos/page.html';
    expect(parseSrc('demo.tapframe', base)).toEqual({
      kind: 'url',
      url: 'http://localhost:4280/demos/demo.tapframe',
    });
    expect(parseSrc('tf_abc123', base)).toEqual({ kind: 'hosted', id: 'tf_abc123' });
    expect(parseSrc('tf_abc-123', base).kind).toBe('url'); // not an id: a relative URL
    for (const bad of [null, '', '  ', 'javascript:alert(1)', 'data:application/zip,x'])
      expect(parseSrc(bad, base).kind).toBe('invalid');
  });

  it('app paths: one leading slash, no backslash or control characters', () => {
    expect(isAppPath('/details?id=1')).toBe(true);
    for (const bad of ['//evil.test', 'details', '/a\\b', '/a\nb', 7, '/' + 'x'.repeat(2048)])
      expect(isAppPath(bad)).toBe(false);
  });
});

// ---------- geometry and scaling ----------

describe('layout', () => {
  const pixel = devices['pixel-8']!;
  const se = devices['iphone-se']!;

  it('portrait with frame: iframe = device width × (height − status bar − bottom bar)', () => {
    const l = layout(pixel, true, false);
    expect(l.stage).toEqual({ w: 436, h: 939 });
    expect(l.screen).toEqual({ x: 12, y: 12, w: 412, h: 915 });
    expect(l.iframe).toEqual({ x: 0, y: 24, w: 412, h: 915 - 24 - 16 });
  });

  it('a preset with tall bezels and no bottom bar', () => {
    const l = layout(se, true, false);
    expect(l.screen).toEqual({ x: 18, y: 90, w: 375, h: 667 });
    expect(l.iframe).toEqual({ x: 0, y: 20, w: 375, h: 647 });
  });

  it('no frame: the stage is the screen', () => {
    const l = layout(pixel, false, false);
    expect(l.stage).toEqual({ w: 412, h: 915 });
    expect(l.screen).toEqual({ x: 0, y: 0, w: 412, h: 915 });
  });

  it('rotated: iframe width and height swap, stage and screen too', () => {
    const p = layout(pixel, true, false);
    const r = layout(pixel, true, true);
    expect(r.iframe.w).toBe(p.iframe.h);
    expect(r.iframe.h).toBe(p.iframe.w);
    expect(r.stage).toEqual({ w: 939, h: 436 });
    expect(r.screen).toEqual({ x: 12, y: 12, w: 915, h: 412 });
  });
});

describe('computeScale', () => {
  const stage = { w: 436, h: 939 };
  it('fit = host width / stage width; host height = stage height × scale', () => {
    expect(computeScale(stage, { w: 218, h: 0 }, 'fit')).toEqual({ scale: 0.5, height: 469.5 });
  });
  it('a number from the attribute wins', () => {
    expect(computeScale(stage, { w: 100, h: 0 }, 0.25)).toEqual({ scale: 0.25, height: 234.75 });
  });
  it('fullscreen fit is also limited by the height', () => {
    expect(computeScale(stage, { w: 2000, h: 939 / 2 }, 'fit', true).scale).toBe(0.5);
  });
  it('no width yet → 1', () => {
    expect(computeScale(stage, { w: 0, h: 0 }, 'fit').scale).toBe(1);
  });
});

// ---------- state machine ----------

describe('state machine', () => {
  const run = (from: State, ...ts: Transition[]) =>
    ts.reduce<State | null>((s, t) => (s === null ? null : nextState(s, t)), from);

  it('the normal lifecycle', () => {
    expect(run('idle', 'start', 'loaded')).toBe('running');
    expect(run('idle', 'start', 'loaded', 'end')).toBe('ended');
    expect(run('idle', 'start', 'loaded', 'restart', 'loaded')).toBe('running');
    expect(run('idle', 'start', 'fail', 'start', 'loaded')).toBe('running');
    expect(run('idle', 'start', 'loaded', 'end', 'start')).toBe('loading');
  });

  it('stop returns to idle from anywhere', () => {
    for (const s of ['idle', 'loading', 'running', 'ended', 'error'] as State[])
      expect(nextState(s, 'stop')).toBe('idle');
  });

  it('rejects transitions that make no sense', () => {
    expect(nextState('idle', 'loaded')).toBeNull();
    expect(nextState('idle', 'end')).toBeNull();
    expect(nextState('loading', 'start')).toBeNull();
    expect(nextState('running', 'start')).toBeNull();
    expect(nextState('ended', 'loaded')).toBeNull();
  });
});

// ---------- clock ----------

describe('clock', () => {
  it('formats local time as HH:MM, 24 h, zero-padded', () => {
    expect(formatClock(new Date(2026, 10, 21, 9, 5))).toBe('09:05');
    expect(formatClock(new Date(2026, 10, 21, 0, 0))).toBe('00:00');
    expect(formatClock(new Date(2026, 10, 21, 23, 59, 59))).toBe('23:59');
  });
  it('ticks on the next minute', () => {
    expect(msToNextMinute(new Date(2026, 10, 21, 9, 5, 30, 250))).toBe(29_750);
    expect(msToNextMinute(new Date(2026, 10, 21, 9, 5, 0, 0))).toBe(60_000);
  });
});

// ---------- bridge ----------

describe('bridge messages', () => {
  const RUNTIME = 'http://localhost:4281';
  const frame = {};
  const msg = (type: string, payload: unknown, extra: Record<string, unknown> = {}) => ({
    tapframe: 1,
    type,
    id: 'm1',
    payload,
    ...extra,
  });
  const valid: Record<string, unknown> = {
    'runtime.ready': { runtimeVersion: '0.0.0' },
    'runtime.loaded': { manifest: {} },
    'runtime.error': { code: 'integrity', message: 'x' },
    'runtime.connect': { camera: true },
    'app.started': { path: '/', appBootMs: 12 },
    'app.route': { path: '/a' },
    'haptics.impact': { style: 'light' },
    'haptics.notify': { type: 'success' },
    'notification.show': { title: 't', body: 'b' },
    'share.open': { url: 'https://x.test' },
    'purchase.sheet': { productId: 'p', title: 't', price: '$1' },
    'biometric.prompt': { reason: 'r' },
    'camera.capture': { source: 'camera' },
    'toast.show': { text: 't' },
    'location.icon': { active: true },
    'analytics.event': { name: 'n', props: { a: 1 } },
  };

  it('parseIncoming (the new-tab port) applies the same envelope and payload checks', () => {
    expect(parseIncoming(msg('toast.show', { text: 'hi' }))).toEqual({
      type: 'toast.show',
      id: 'm1',
      payload: { text: 'hi' },
    });
    expect(parseIncoming(msg('runtime.connect', {}))).not.toBeNull();
    for (const bad of [
      null,
      msg('toast.show', { text: 5 }),
      msg('toast.show', { text: 'x' }, { replyTo: 'r' }),
      msg('system.back', {}),
      msg('runtime.connect', { camera: 'yes' }),
    ])
      expect(parseIncoming(bad)).toBeNull();
  });

  it('accepts a message from our frame at the runtime origin', () => {
    expect(
      acceptMessage(
        { source: frame, origin: RUNTIME, data: msg('toast.show', { text: 'hi' }) },
        frame,
        RUNTIME,
      ),
    ).toEqual({
      type: 'toast.show',
      id: 'm1',
      payload: { text: 'hi' },
    });
  });

  it('rejects the wrong source, the wrong origin, no source, and malformed envelopes', () => {
    const data = msg('toast.show', { text: 'hi' });
    expect(acceptMessage({ source: {}, origin: RUNTIME, data }, frame, RUNTIME)).toBeNull();
    expect(
      acceptMessage({ source: frame, origin: 'http://localhost:4280', data }, frame, RUNTIME),
    ).toBeNull();
    expect(acceptMessage({ source: null, origin: RUNTIME, data }, null, RUNTIME)).toBeNull();
    for (const bad of [
      null,
      'x',
      { ...data, tapframe: 2 },
      { ...data, id: '' },
      { ...data, replyTo: 'r' }, // the player never receives replies
      { ...data, type: 'system.back' }, // a player → client type
      { ...data, type: 'unknown.type' },
      { ...data, payload: { text: 5 } },
      { ...data, payload: null },
    ])
      expect(
        acceptMessage({ source: frame, origin: RUNTIME, data: bad }, frame, RUNTIME),
      ).toBeNull();
  });

  it('checks every payload the same way as @tapframe/schema', () => {
    const schemas = MessagePayloads as Record<
      string,
      { safeParse: (v: unknown) => { success: boolean } }
    >;
    for (const [type, check] of Object.entries(PAYLOAD_CHECKS)) {
      // runtime.loaded: the runtime has validated the manifest; the player reads it defensively (manifestInfo).
      if (type === 'runtime.loaded') continue;
      expect(schemas[type], type).toBeDefined();
      expect(check(valid[type] as Record<string, unknown>), type).toBe(true);
      expect(schemas[type]!.safeParse(valid[type]).success, type).toBe(true);
      // Every required field removed or wrongly typed → both reject.
      for (const key of Object.keys(valid[type] as object)) {
        const broken = { ...(valid[type] as object), [key]: Symbol('bad') };
        expect(check(broken as Record<string, unknown>), `${type}.${key}`).toBe(
          schemas[type]!.safeParse(broken).success,
        );
      }
    }
    // Every client → player and runtime → player message type has a check.
    for (const type of Object.keys(schemas)) {
      if (!type.startsWith('system.') && type !== 'runtime.load' && type !== 'runtime.close')
        expect(PAYLOAD_CHECKS[type], type).toBeDefined();
    }
  });

  it('builds envelopes and replies; session ids match the runtime format', () => {
    expect(envelope('system.back', {})).toEqual({
      tapframe: 1,
      type: 'system.back',
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      payload: {},
    });
    const r = replyTo({ type: 'share.open', id: 'req', payload: {} }, { action: 'shared' });
    expect(r).toMatchObject({
      tapframe: 1,
      type: 'share.open',
      replyTo: 'req',
      payload: { action: 'shared' },
    });
    expect(r.id).not.toBe('req');
    const ids = new Set(Array.from({ length: 50 }, newSessionId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  });

  it('reads the manifest defensively', () => {
    expect(manifestInfo({})).toEqual({
      name: 'Demo',
      look: 'android',
      startPath: '/',
      maxMinutes: 10,
      statusBar: { style: 'dark-content', background: '#ffffff' },
    });
    expect(
      manifestInfo({
        name: 'x'.repeat(200),
        device: { preset: 'iphone-16' },
        platformLook: 'ios',
        startPath: '/home',
        session: { maxMinutes: 3 },
        statusBar: { style: 'light-content', background: '#000' },
      }),
    ).toMatchObject({
      device: 'iphone-16',
      look: 'ios',
      startPath: '/home',
      maxMinutes: 3,
      name: 'x'.repeat(80),
    });
    expect(manifestInfo({ session: { maxMinutes: 600 } }).maxMinutes).toBe(10);
  });
});

// ---------- errors ----------

describe('errors', () => {
  it('maps runtime codes, unknown → unsupported-format', () => {
    expect(toErrorCode('integrity')).toBe('integrity');
    expect(toErrorCode('sw-unavailable')).toBe('sw-unavailable');
    expect(toErrorCode('nope')).toBe('unsupported-format');
    expect(toErrorCode(undefined)).toBe('unsupported-format');
  });
  it('visitor texts and actions per spec', () => {
    expect(ERRORS['fetch-failed']).toEqual({ text: "Couldn't load this demo.", action: 'retry' });
    expect(ERRORS['runtime-timeout'].action).toBe('retry');
    expect(ERRORS['sw-unavailable'].action).toBe('new-tab');
    expect(ERRORS['too-large'].text).toBe('This demo is too large to load.');
    expect(ERRORS['unsupported-src'].text).toBe("Hosted demos aren't available yet.");
  });
});

// ---------- fetch ----------

describe('fetchFile', () => {
  const stream = (chunks: number[]) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const n of chunks) c.enqueue(new Uint8Array(n).fill(7));
        c.close();
      },
    });
  const respond = (
    body: ReadableStream<Uint8Array> | null,
    headers: Record<string, string> = {},
    status = 200,
  ) => vi.fn(async () => new Response(body, { status, headers })) as unknown as typeof fetch;

  it('reads the body with progress', async () => {
    const progress = vi.fn();
    const buf = await fetchFile('x', progress, respond(stream([3, 4]), { 'content-length': '7' }));
    expect(new Uint8Array(buf)).toEqual(new Uint8Array(7).fill(7));
    expect(progress.mock.calls).toEqual([
      [3, 7],
      [7, 7],
    ]);
  });

  it('too-large from Content-Length before reading, and from the bytes when it lies or is absent', async () => {
    await expect(
      fetchFile(
        'x',
        undefined,
        respond(stream([1]), { 'content-length': String(MAX_FILE_BYTES + 1) }),
      ),
    ).rejects.toMatchObject({
      code: 'too-large',
    });
    await expect(fetchFile('x', undefined, respond(stream([6, 6])), 10)).rejects.toMatchObject({
      code: 'too-large',
    });
    await expect(
      fetchFile('x', undefined, respond(stream([6, 6]), { 'content-length': '4' }), 10),
    ).rejects.toMatchObject({
      code: 'too-large',
    });
  });

  it('fetch-failed for network errors and non-2xx', async () => {
    const boom = vi.fn(async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch;
    await expect(fetchFile('x', undefined, boom)).rejects.toBeInstanceOf(PlayerError);
    await expect(fetchFile('x', undefined, boom)).rejects.toMatchObject({ code: 'fetch-failed' });
    await expect(fetchFile('x', undefined, respond(null, {}, 404))).rejects.toMatchObject({
      code: 'fetch-failed',
    });
  });
});
