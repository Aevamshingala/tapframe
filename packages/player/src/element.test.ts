// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TapframeElement } from './index.js';
import type { Envelope } from './lib/bridge.js';

const RUNTIME = 'http://localhost:4281';

type Player = TapframeElement;
const shadow = (p: Player) => p.shadowRoot!;
const $ = <T extends Element = HTMLElement>(p: Player, sel: string) =>
  shadow(p).querySelector(sel) as T;

function mount(attrs: Record<string, string> = {}): Player {
  const p = document.createElement('tap-frame') as Player;
  for (const [k, v] of Object.entries({
    src: '/demo.tapframe',
    'runtime-origin': RUNTIME,
    ...attrs,
  }))
    p.setAttribute(k, v);
  document.body.append(p);
  return p;
}

/**
 * jsdom gives iframes inside a shadow root no contentWindow, so each iframe gets a stand-in window
 * (just `postMessage`), and messages are plain events with source/origin/data, as the player reads them.
 */
const windows = new WeakMap<HTMLIFrameElement, { postMessage: ReturnType<typeof vi.fn> }>();
Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
  configurable: true,
  get(this: HTMLIFrameElement) {
    if (!this.isConnected) return null;
    let w = windows.get(this);
    if (!w) windows.set(this, (w = { postMessage: vi.fn() }));
    return w;
  },
});

/** What the runtime iframe would post, from the given window and origin. */
function fromRuntime(
  source: unknown,
  type: string,
  payload: unknown,
  origin = RUNTIME,
  id = `r-${Math.random()}`,
) {
  const e = new Event('message');
  Object.defineProperties(e, {
    source: { value: source },
    origin: { value: origin },
    data: { value: { tapframe: 1, type, id, payload } },
  });
  window.dispatchEvent(e);
}

const events = (p: Player) => {
  const log: { type: string; detail: unknown }[] = [];
  for (const type of ['ready', 'start', 'screen', 'end', 'error'])
    p.addEventListener(type, (e) => log.push({ type, detail: (e as CustomEvent).detail }));
  return log;
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-length': '3' } }),
    ),
  );
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Starts the player and plays the runtime's part of the handshake. */
async function run(p: Player) {
  const started = p.start();
  await vi.waitFor(() => expect($(p, 'iframe')).not.toBeNull());
  const iframe = $<HTMLIFrameElement>(p, 'iframe');
  const post = (iframe.contentWindow as unknown as { postMessage: ReturnType<typeof vi.fn> })
    .postMessage;
  fromRuntime(iframe.contentWindow, 'runtime.ready', { runtimeVersion: '0.0.0' });
  await vi.waitFor(() => expect(post).toHaveBeenCalled());
  fromRuntime(iframe.contentWindow, 'runtime.loaded', {
    manifest: {
      name: 'Fixture',
      platformLook: 'android',
      session: { maxMinutes: 10 },
      statusBar: { style: 'light-content', background: '#123456' },
    },
  });
  await started;
  return { iframe, post };
}

describe('<tap-frame>', () => {
  it('is defined once and renders the frame, poster and controls without fetching', () => {
    expect(customElements.get('tap-frame')).toBe(TapframeElement);
    const p = mount();
    expect($(p, '[part=frame] svg')).not.toBeNull();
    expect($(p, '[part=poster]').hidden).toBe(false);
    expect($(p, '.play').getAttribute('aria-label')).toBe('Play demo');
    expect(
      [...shadow(p).querySelectorAll('[part=controls] button')].map((b) =>
        b.getAttribute('aria-label'),
      ),
    ).toEqual(['Restart demo', 'Back']);
    expect($(p, 'iframe')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(p.state).toBe('idle');
    expect($(p, '.clock').textContent).toMatch(/^\d\d:\d\d$/);
  });

  it('renders the controls the attribute asks for, as real buttons', () => {
    const p = mount({ controls: 'rotate,device,fullscreen' });
    const buttons = [...shadow(p).querySelectorAll<HTMLButtonElement>('[part=controls] button')];
    expect(buttons.map((b) => b.className)).toEqual(['rotate', 'device', 'fullscreen']);
    expect(buttons.every((b) => b.type === 'button' && b.getAttribute('aria-label'))).toBe(true);
    p.setAttribute('controls', '');
    expect($(p, '[part=controls]').hidden).toBe(true);
  });

  it('runs the handshake: iframe with the sandbox, runtime.load with a new session, ready + start events', async () => {
    const p = mount({ 'start-path': '/details' });
    const log = events(p);
    const { iframe, post } = await run(p);
    expect(iframe.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin allow-popups allow-forms',
    );
    expect(iframe.title).toBe('Tapframe demo');
    expect(iframe.src).toBe(`${RUNTIME}/runtime.html?v=0.0.0`);
    const [load, origin, transfer] = post.mock.calls[0]! as [
      { type: string; payload: Record<string, unknown> },
      string,
      ArrayBuffer[],
    ];
    expect(load.type).toBe('runtime.load');
    expect(origin).toBe(RUNTIME); // only to the runtime origin
    expect(load.payload).toMatchObject({
      device: 'pixel-8',
      platformLook: 'android',
      startPath: '/details',
    });
    expect(load.payload.sessionId).toMatch(/^[0-9a-f]{32}$/);
    expect(transfer[0]).toBe(load.payload.file);
    expect(p.state).toBe('running');
    await expect(p.ready).resolves.toBeUndefined();
    expect(log.map((e) => e.type)).toEqual(['ready', 'start']);
    expect($(p, '[part=poster]').hidden).toBe(true);
    // Status bar colours from the manifest.
    expect($(p, '.status').style.background).toBe('rgb(18, 52, 86)');
    expect($(p, '.status').style.color).toBe('rgb(255, 255, 255)');
  });

  it('ignores messages from another window or another origin', async () => {
    const p = mount();
    const log = events(p);
    const { iframe } = await run(p);
    fromRuntime(window, 'app.route', { path: '/x' }); // wrong source
    fromRuntime(iframe.contentWindow, 'app.route', { path: '/y' }, 'http://localhost:4280'); // wrong origin
    fromRuntime(iframe.contentWindow, 'app.route', { path: 5 }); // invalid payload
    fromRuntime(iframe.contentWindow, 'app.route', { path: '/ok' });
    expect(log.filter((e) => e.type === 'screen').map((e) => e.detail)).toEqual([{ path: '/ok' }]);
  });

  it('refuses a runtime on the page’s own origin', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const p = mount({ 'runtime-origin': location.origin });
    const log = events(p);
    await p.start();
    expect(p.state).toBe('error');
    expect(log).toEqual([
      { type: 'error', detail: { code: 'same-origin-runtime', message: expect.any(String) } },
    ]);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('runtime-origin must not be the page origin'),
    );
    expect($(p, 'iframe')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows unsupported-src for a hosted id in Phase 1', async () => {
    const p = mount({ src: 'tf_abc123' });
    const log = events(p);
    await p.start();
    expect(log[0]).toMatchObject({ type: 'error', detail: { code: 'unsupported-src' } });
    expect($(p, '.card .msg').textContent).toBe("Hosted demos aren't available yet.");
  });

  it('fetch-failed shows Retry, and Retry starts again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    );
    const p = mount();
    await p.start();
    expect(p.state).toBe('error');
    expect($(p, '.card .msg').textContent).toBe("Couldn't load this demo.");
    const retry = $<HTMLButtonElement>(p, '.card .action');
    expect(retry.textContent).toBe('Retry');
    retry.click();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it('a runtime.error during load becomes the player error (integrity)', async () => {
    const p = mount();
    const log = events(p);
    const started = p.start();
    await vi.waitFor(() => expect($(p, 'iframe')).not.toBeNull());
    const w = $<HTMLIFrameElement>(p, 'iframe').contentWindow;
    fromRuntime(w, 'runtime.ready', { runtimeVersion: '0.0.0' });
    await vi.waitFor(() => expect(p.state).toBe('loading'));
    await new Promise((r) => setTimeout(r, 0));
    fromRuntime(w, 'runtime.error', { code: 'integrity', message: 'bad hash' });
    await started;
    expect(log.at(-1)).toEqual({
      type: 'error',
      detail: { code: 'integrity', message: 'bad hash' },
    });
    expect($(p, '.card .msg').textContent).toBe('This demo file is damaged.');
    expect($(p, 'iframe')).toBeNull();
  });

  it('runtime-timeout when the runtime never says ready (10 s)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const p = mount();
      const log = events(p);
      const started = p.start();
      await vi.waitFor(() => expect($(p, 'iframe')).not.toBeNull());
      await vi.advanceTimersByTimeAsync(10_000);
      await started;
      expect(log[0]).toMatchObject({ type: 'error', detail: { code: 'runtime-timeout' } });
    } finally {
      vi.useRealTimers();
    }
  });

  it('acts out messages and replies only to the request, via replyTo', async () => {
    const p = mount();
    const { iframe, post } = await run(p);
    const w = iframe.contentWindow;
    const layer = $(p, '.layer');

    fromRuntime(w, 'toast.show', { text: '<img src=x onerror=alert(1)>' });
    expect(layer.querySelector('.toast')!.textContent).toBe('<img src=x onerror=alert(1)>'); // text, not HTML
    expect(layer.querySelector('img')).toBeNull();

    fromRuntime(w, 'notification.show', {
      title: 'Hi',
      body: 'There',
      icon: 'https://tracker.test/i.png',
    });
    const banner = layer.querySelector('.banner')!;
    expect(banner.textContent).toBe('HiThere');
    expect(banner.querySelector('img')).toBeNull(); // only data: icons

    fromRuntime(w, 'location.icon', { active: true });
    expect($(p, '.loc').classList.contains('on')).toBe(true);

    fromRuntime(w, 'share.open', { url: 'https://x.test' }, RUNTIME, 'share-1');
    const close = [...layer.querySelectorAll('.sheet button')].find(
      (b) => b.textContent === 'Close',
    ) as HTMLButtonElement;
    close.click();
    await vi.waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        {
          tapframe: 1,
          type: 'share.open',
          id: expect.any(String),
          replyTo: 'share-1',
          payload: { action: 'dismissed' },
        },
        RUNTIME,
        [],
      ),
    );
    expect(layer.querySelector('.sheet')).toBeNull();
  });

  it('haptics shake the stage', async () => {
    const p = mount();
    const { iframe } = await run(p);
    fromRuntime(iframe.contentWindow, 'haptics.impact', { style: 'medium' });
    expect($(p, '.stage').classList.contains('shaking')).toBe(true);
  });

  it('back control and navigate() post system messages; unsafe paths are ignored', async () => {
    const p = mount();
    const { post } = await run(p);
    $<HTMLButtonElement>(p, '[part=controls] .back').click();
    p.navigate('/details');
    p.navigate('//evil.test');
    const types = post.mock.calls
      .slice(1)
      .map(([m]) => [(m as { type: string }).type, (m as { payload: unknown }).payload]);
    expect(types).toEqual([
      ['system.back', {}],
      ['system.navigate', { path: '/details' }],
    ]);
  });

  it('setDevice and rotate resize the same iframe in place (never moved or recreated)', async () => {
    const p = mount({ controls: 'rotate' });
    const { iframe } = await run(p);
    const viewport = $(p, '.viewport');
    expect([viewport.style.width, viewport.style.height]).toEqual(['412px', '875px']);
    p.setDevice('iphone-16');
    expect([viewport.style.width, viewport.style.height]).toEqual(['393px', `${852 - 54 - 34}px`]);
    $<HTMLButtonElement>(p, '[part=controls] .rotate').click();
    expect([viewport.style.width, viewport.style.height]).toEqual([`${852 - 54 - 34}px`, '393px']);
    expect($(p, 'iframe')).toBe(iframe);
    p.setDevice('bogus');
    expect(viewport.style.height).toBe('393px');
  });

  it('stop() removes the iframe, shows the poster and ends with reason user', async () => {
    const p = mount();
    const log = events(p);
    await run(p);
    p.stop();
    expect($(p, 'iframe')).toBeNull();
    expect($(p, '[part=poster]').hidden).toBe(false);
    expect(p.state).toBe('idle');
    expect(log.at(-1)).toEqual({
      type: 'end',
      detail: { reason: 'user', seconds: expect.any(Number) },
    });
  });

  it('__testSessionMs ends the session (local runtime only) with reason timeout', async () => {
    const p = mount();
    p.__testSessionMs = 30;
    const log = events(p);
    await run(p);
    await vi.waitFor(() => expect(p.state).toBe('ended'));
    expect(log.at(-1)).toMatchObject({ type: 'end', detail: { reason: 'timeout' } });
    expect($(p, '.card .msg').textContent).toBe('Demo ended');
    expect($(p, '.card .action').textContent).toBe('Restart');
    expect($(p, 'iframe')).toBeNull();
  });

  it('__testSessionMs is ignored for a non-local runtime', async () => {
    const p = mount({ 'runtime-origin': 'https://run.tapframe.dev' });
    p.__testSessionMs = 30;
    const started = p.start();
    await vi.waitFor(() => expect($(p, 'iframe')).not.toBeNull());
    const w = $<HTMLIFrameElement>(p, 'iframe').contentWindow;
    fromRuntime(w, 'runtime.ready', { runtimeVersion: '0' }, 'https://run.tapframe.dev');
    await new Promise((r) => setTimeout(r, 0));
    fromRuntime(w, 'runtime.loaded', { manifest: {} }, 'https://run.tapframe.dev');
    await started;
    await new Promise((r) => setTimeout(r, 80));
    expect(p.state).toBe('running');
  });

  it('restart() sends system.reset and loads again with a new session after runtime.ready', async () => {
    const p = mount();
    const { iframe, post } = await run(p);
    const first = (post.mock.calls[0]![0] as { payload: { sessionId: string } }).payload.sessionId;
    const restarted = p.restart();
    expect((post.mock.calls[1]![0] as { type: string }).type).toBe('system.reset');
    fromRuntime(iframe.contentWindow, 'runtime.ready', { runtimeVersion: '0.0.0' });
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(3));
    const second = post.mock.calls[2]![0] as { type: string; payload: { sessionId: string } };
    expect(second.type).toBe('runtime.load');
    expect(second.payload.sessionId).not.toBe(first);
    fromRuntime(iframe.contentWindow, 'runtime.loaded', { manifest: {} });
    await restarted;
    expect(p.state).toBe('running');
    expect($(p, 'iframe')).toBe(iframe); // same iframe
  });

  it('a src change stops the demo and forgets the file', async () => {
    const p = mount();
    await run(p);
    p.setAttribute('src', '/other.tapframe');
    expect(p.state).toBe('idle');
    expect($(p, 'iframe')).toBeNull();
  });

  it('keeps __testSessionMs set before the element was defined (upgrade)', async () => {
    const el = document.createElement('tap-frame-late') as HTMLElement & {
      __testSessionMs?: number;
    };
    el.__testSessionMs = 1234;
    document.body.append(el);
    customElements.define('tap-frame-late', class extends TapframeElement {});
    expect((el as unknown as TapframeElement).__testSessionMs).toBe(1234);
  });

  it('autoplay=off hides the play button', () => {
    expect($(mount({ autoplay: 'off' }), '.play').hidden).toBe(true);
  });
});

describe('nav attribute (M1.5-a)', () => {
  const height = (p: Player) => $(p, '.viewport').style.height;

  it('gesture by default; three-button draws a taller bar with back, home and recents', () => {
    const p = mount();
    expect(height(p)).toBe(`${915 - 24 - 16}px`);
    expect($(p, '.screen').classList.contains('nav3')).toBe(false);
    p.setAttribute('nav', 'three-button');
    expect(height(p)).toBe(`${915 - 24 - 48}px`);
    expect($(p, '.screen').classList.contains('nav3')).toBe(true);
    expect(
      [...shadow(p).querySelectorAll('.nav button')].map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Back', 'Home', 'Recent apps']);
    p.setAttribute('nav', 'bogus');
    expect(height(p)).toBe(`${915 - 24 - 16}px`);
  });

  it('is Android only: an iOS device keeps its home indicator', () => {
    const p = mount({ nav: 'three-button', device: 'iphone-16' });
    expect(height(p)).toBe(`${852 - 54 - 34}px`);
    expect($(p, '.screen').classList.contains('nav3')).toBe(false);
  });

  it('back → system.back; home → system.navigate to the start path; recents does nothing', async () => {
    const p = mount({ nav: 'three-button', 'start-path': '/home' });
    const { post } = await run(p);
    $<HTMLButtonElement>(p, '.nav .back').click();
    $<HTMLButtonElement>(p, '.nav .home').click();
    $<HTMLButtonElement>(p, '.nav .recents').click();
    p.removeAttribute('start-path');
    $<HTMLButtonElement>(p, '.nav .home').click(); // falls back to the manifest startPath ('/')
    expect(
      post.mock.calls
        .slice(1)
        .map(([m]) => [(m as { type: string }).type, (m as Envelope).payload]),
    ).toEqual([
      ['system.back', {}],
      ['system.navigate', { path: '/home' }],
      ['system.navigate', { path: '/' }],
    ]);
  });
});

describe('allow="camera" (M1.5-b)', () => {
  const file = (manifest: unknown) =>
    zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)) }, { level: 0 });
  const serve = (bytes: Uint8Array) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(bytes as BodyInit)),
    );

  it('only when the manifest enables the camera shim’s webcam option', async () => {
    serve(file({ shims: { 'expo-image-picker': { shim: 'camera', options: { webcam: true } } } }));
    const { iframe } = await run(mount());
    expect(iframe.getAttribute('allow')).toBe('camera');
  });

  it('never otherwise (no option, an unreadable file)', async () => {
    serve(file({ shims: { 'expo-image-picker': { shim: 'camera' } } }));
    expect((await run(mount())).iframe.hasAttribute('allow')).toBe(false);
    document.body.replaceChildren();
    serve(new Uint8Array([1, 2, 3]));
    expect((await run(mount())).iframe.hasAttribute('allow')).toBe(false);
  });
});

describe('new-tab fallback (SEC-R11)', () => {
  type Popup = { postMessage: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };

  /** Fails the iframe path with sw-unavailable, then clicks "Open demo in a new tab". */
  async function openTab(attrs: Record<string, string> = {}) {
    const popup: Popup = { postMessage: vi.fn(), close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const p = mount(attrs);
    const started = p.start();
    await vi.waitFor(() => expect($(p, 'iframe')).not.toBeNull());
    fromRuntime($<HTMLIFrameElement>(p, 'iframe').contentWindow, 'runtime.error', {
      code: 'sw-unavailable',
      message: 'blocked',
    });
    await started;
    const button = $<HTMLButtonElement>(p, '.card .action');
    expect(button.textContent).toBe('Open demo in a new tab');
    button.click();
    expect(open).toHaveBeenCalledWith(`${RUNTIME}/runtime.html?v=0.0.0`, '_blank');
    return { p, popup };
  }

  /** Plays the tab shell's part: hello from the popup, then take the port the player sends back. */
  async function connect(popup: Popup) {
    fromRuntime(popup, 'runtime.connect', {});
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalled());
    const [msg, origin, transfer] = popup.postMessage.mock.calls[0]! as [
      Envelope,
      string,
      MessagePort[],
    ];
    const port = transfer[0]!;
    const received: Envelope[] = [];
    port.onmessage = (e) => received.push(e.data as Envelope);
    const send = (type: string, payload: unknown, id = `t-${Math.random()}`) =>
      port.postMessage({ tapframe: 1, type, id, payload });
    return { msg, origin, port, received, send };
  }

  afterEach(() => document.body.replaceChildren());

  it('hands the tab a MessagePort (to the runtime origin only), then talks only over it', async () => {
    const { p, popup } = await openTab();
    const log = events(p);
    const tab = await connect(popup);
    expect(tab.msg).toMatchObject({ type: 'runtime.connect', payload: { camera: false } });
    expect(tab.origin).toBe(RUNTIME);
    expect(tab.port).toBeInstanceOf(MessagePort);

    tab.send('runtime.ready', { runtimeVersion: '0.0.0' });
    await vi.waitFor(() => expect(tab.received.map((m) => m.type)).toEqual(['runtime.load']));
    tab.send('runtime.loaded', { manifest: { name: 'Tab' } });
    await vi.waitFor(() => expect(p.state).toBe('running'));
    expect($(p, '.card .msg').textContent).toBe('The demo is open in a new tab.');

    tab.send('app.route', { path: '/tab' });
    await vi.waitFor(() =>
      expect(log.filter((e) => e.type === 'screen').map((e) => e.detail)).toEqual([
        { path: '/tab' },
      ]),
    );
    p.navigate('/details');
    await vi.waitFor(() => expect(tab.received.at(-1)?.type).toBe('system.navigate'));
    // The tab's window never gets another message: nothing there can carry a reference to us.
    expect(popup.postMessage).toHaveBeenCalledTimes(1);
    // Stopping asks the tab to close itself: the player can't (no opener relationship any more).
    p.stop();
    await vi.waitFor(() => expect(tab.received.at(-1)?.type).toBe('runtime.close'));
    expect(popup.close).not.toHaveBeenCalled();
  });

  it('before the tab has connected, stop() closes it directly', async () => {
    const { p, popup } = await openTab();
    p.stop();
    expect(popup.close).toHaveBeenCalled();
  });

  it('after connecting, window messages from the tab are ignored; port messages are still checked', async () => {
    const { p, popup } = await openTab();
    const log = events(p);
    const tab = await connect(popup);
    tab.send('runtime.ready', { runtimeVersion: '0.0.0' });
    await vi.waitFor(() => expect(tab.received).toHaveLength(1));
    tab.send('runtime.loaded', { manifest: {} });
    await vi.waitFor(() => expect(p.state).toBe('running'));
    fromRuntime(popup, 'app.route', { path: '/forged-window' });
    tab.send('app.route', { path: 5 }); // invalid payload
    tab.send('app.route', { path: '/ok' });
    await vi.waitFor(() => expect(log.some((e) => e.type === 'screen')).toBe(true));
    expect(log.filter((e) => e.type === 'screen').map((e) => e.detail)).toEqual([{ path: '/ok' }]);
    p.stop();
  });

  it('a hello from another window or origin gets no port', async () => {
    const { p, popup } = await openTab();
    fromRuntime(window, 'runtime.connect', {});
    fromRuntime(popup, 'runtime.connect', {}, 'http://evil.test');
    fromRuntime(popup, 'runtime.ready', { runtimeVersion: '0' }); // not the hello
    await new Promise((r) => setTimeout(r, 0));
    expect(popup.postMessage).not.toHaveBeenCalled();
    p.stop();
  });

  it('passes the webcam decision to the tab', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            zipSync(
              {
                'manifest.json': strToU8(
                  JSON.stringify({ shims: { c: { shim: 'camera', options: { webcam: true } } } }),
                ),
              },
              { level: 0 },
            ) as BodyInit,
          ),
      ),
    );
    const { p, popup } = await openTab();
    expect((await connect(popup)).msg.payload).toEqual({ camera: true });
    p.stop();
  });

  it('is not offered where MessageChannel is missing (no secure channel)', async () => {
    vi.stubGlobal('MessageChannel', undefined);
    const p = mount();
    const started = p.start();
    await vi.waitFor(() => expect($(p, 'iframe')).not.toBeNull());
    fromRuntime($<HTMLIFrameElement>(p, 'iframe').contentWindow, 'runtime.error', {
      code: 'sw-unavailable',
      message: 'blocked',
    });
    await started;
    expect($(p, '.card .msg').textContent).toBe("This browser can't run the demo here.");
    expect($<HTMLButtonElement>(p, '.card .action').hidden).toBe(true);
  });
});
