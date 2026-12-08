// <tap-frame> (spec › Player package). Decisions live in ./lib (pure, unit tested) and the drawn
// system UI in ./ui; this file wires the lifecycle, the runtime handshake and the controls.
import { devices, renderFrameSvg } from '@tapframe/devices';
import {
  DEFAULT_DEVICE,
  isAppPath,
  isDeviceKey,
  isLocalOrigin,
  parseAutoplay,
  parseColor,
  parseControls,
  parseLook,
  parseNav,
  parseRuntimeOrigin,
  parseScale,
  parseSrc,
  resolveDevice,
  THREE_BUTTON_BAR,
  type Control,
} from './lib/attributes.js';
import {
  acceptMessage,
  envelope,
  manifestInfo,
  newSessionId,
  parseIncoming,
  replyTo,
  type Envelope,
  type Incoming,
  type ManifestInfo,
} from './lib/bridge.js';
import { formatClock, msToNextMinute } from './lib/clock.js';
import { ERRORS, PlayerError, toErrorCode, type ErrorCode } from './lib/errors.js';
import { computeScale, layout, type Layout } from './lib/geometry.js';
import { fetchFile } from './lib/load.js';
import { readManifest, webcamEnabled } from './lib/manifest.js';
import { lockScroll, MOBILE_QUERY, unlockScroll } from './lib/mobile.js';
import { nextState, type State, type Transition } from './lib/state.js';
import { ICONS } from './ui/icons.js';
import { STYLES } from './ui/styles.js';
import {
  biometricDialog,
  flash,
  purchaseSheet,
  shareSheet,
  showBanner,
  showToast,
  type Modal,
} from './ui/system.js';

declare const __PLAYER_VERSION__: string;
export const PLAYER_VERSION = typeof __PLAYER_VERSION__ === 'string' ? __PLAYER_VERSION__ : '0.0.0';

const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-forms';
const READY_TIMEOUT_MS = 10_000;
const LOADED_TIMEOUT_MS = 20_000;
const RESTART_TIMEOUT_MS = 3_000;
const SHAKE_MS = 200;
const VIBRATE_ICON_MS = 600;

const CONTROL_LABELS: Record<Control, string> = {
  restart: 'Restart demo',
  back: 'Back',
  rotate: 'Rotate',
  device: 'Change device',
  fullscreen: 'Full screen',
};

type Waiter = {
  type: 'runtime.ready' | 'runtime.loaded';
  resolve: (payload: Record<string, unknown>) => void;
  reject: (err: PlayerError) => void;
};

const RING = `<svg class="ring" viewBox="0 0 72 72" role="progressbar" aria-label="Loading demo"><circle class="track" cx="36" cy="36" r="30"/><circle class="bar" cx="36" cy="36" r="30" stroke-dasharray="188.5" stroke-dashoffset="188.5"/></svg>`;
const CARD = `<div class="card" role="alert" hidden><p class="msg"></p><button type="button" class="action"></button></div>`;

// .mcard and .overlay are the phone/tablet mode (M3.1): a poster card, and a modal <dialog> (top
// layer, so no transformed ancestor can clip it) with its own viewport, system UI layer and cards.
const TEMPLATE = `<style>${STYLES}</style>
<div class="box"><div class="scaler"><div class="stage" part="stage">
  <div class="frame" part="frame"></div>
  <div class="screen">
    <div class="status"><span class="clock"></span><span class="icons">
      <span class="vib">${ICONS.vibrate}</span><span class="loc">${ICONS.location}</span>${ICONS.signal}${ICONS.wifi}${ICONS.battery}
    </span></div>
    <div class="viewport"></div>
    <div class="bottom"><div class="pill"></div><div class="nav">
      <button type="button" class="nb back" aria-label="Back">${ICONS.navBack}</button><button type="button" class="nb home" aria-label="Home">${ICONS.navHome}</button><button type="button" class="nb recents" aria-label="Recent apps" aria-disabled="true">${ICONS.navRecents}</button>
    </div></div>
    <div class="layer"></div>
    <div class="poster" part="poster"><img alt="">
      <div class="name"></div>
      <button class="play" type="button" aria-label="Play demo">${ICONS.play}</button>
      ${RING}
    </div>
    ${CARD}
  </div>
</div></div></div>
<div class="controls" part="controls"></div>
<div class="mcard" hidden><img alt=""><div class="name"></div><button type="button" class="open">Open demo</button></div>
<dialog class="overlay" aria-label="Demo">
  <div class="oscreen">
    <div class="viewport"></div>
    <div class="layer"></div>
    <div class="poster"><div class="name"></div>${RING}</div>
    ${CARD}
  </div>
  <button type="button" class="close" aria-label="Close demo">${ICONS.close}</button>
</dialog>`;

export class TapframeElement extends HTMLElement {
  static readonly observedAttributes = [
    'src',
    'device',
    'color',
    'controls',
    'scale',
    'poster',
    'autoplay',
    'nav',
    'look',
  ];

  /** Resolves after the first `runtime.loaded`. */
  readonly ready: Promise<void>;
  /**
   * Test only (not public API): session length override, honoured only with a local runtime-origin.
   * `declare`, not a class field: a field would reset a value set before the element was upgraded.
   */
  declare __testSessionMs?: number;

  #resolveReady: () => void = () => undefined;
  #state: State = 'idle';
  #root: ShadowRoot;
  #q = <T extends Element = HTMLElement>(sel: string) => this.#root.querySelector(sel) as T;
  #connected = false;
  /** Bumped to cancel an in-flight load, restart or handshake. */
  #token = 0;
  #buffer?: ArrayBuffer;
  #bufferUrl?: string;
  #iframe?: HTMLIFrameElement;
  #popup: Window | null = null;
  /** New-tab fallback: the only channel to the tab once it has severed its opener (SEC-R11). */
  #port?: MessagePort;
  /** `allow="camera"`: the manifest in #buffer enables the camera shim's webcam option (M1.5-b). */
  #camera = false;
  #origin = '';
  #waiter?: Waiter;
  #waitTimer?: ReturnType<typeof setTimeout>;
  #manifest?: ManifestInfo;
  #deviceOverride?: string;
  #rotated = false;
  #layout?: Layout;
  #startedAt = 0;
  #sessionTimer?: ReturnType<typeof setTimeout>;
  #clockTimer?: ReturnType<typeof setTimeout>;
  #modal?: { modal: Modal<unknown>; request: Incoming };
  #resize?: ResizeObserver;
  #visible?: IntersectionObserver;
  #media?: MediaQueryList;
  /** Poster card instead of the frame (M3.1); only changes while idle (M3.1-a). */
  #mobile = false;
  #overlayOpen = false;
  /** Gets focus back when the overlay closes: the Open demo button, or what had focus. */
  #returnFocus?: HTMLElement | null;

  constructor() {
    super();
    this.ready = new Promise((resolve) => (this.#resolveReady = resolve));
    this.#root = this.attachShadow({ mode: 'open' });
    this.#root.innerHTML = TEMPLATE;
    this.#q('.play').addEventListener('click', () => void this.start());
    for (const b of this.#root.querySelectorAll('.card .action'))
      b.addEventListener('click', () => this.#cardAction());
    this.#q('.nav .back').addEventListener('click', () => this.#navBack());
    this.#q('.nav .home').addEventListener('click', () => this.#navHome());
    const open = this.#q('.open');
    open.addEventListener('click', () => {
      this.#returnFocus = open; // Safari doesn't focus a clicked button, so say it explicitly
      void this.start();
    });
    const dialog = this.#q<HTMLDialogElement>('.overlay');
    this.#q('.overlay .close').addEventListener('click', () => this.stop());
    // Esc: the same as the close button (M3.1-d).
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.stop();
    });
    // Closed some other way (e.g. the browser ignored preventDefault): still a stop. After stop()
    // #overlayOpen is false, so this never ends the demo twice; `dialog.open` covers a stop() then
    // start() before this (queued) event arrives.
    dialog.addEventListener('close', () => {
      if (this.#overlayOpen && !dialog.open) this.stop();
    });
  }

  get state(): State {
    return this.#state;
  }

  // ---------- lifecycle ----------

  connectedCallback(): void {
    this.#connected = true;
    window.addEventListener('message', this.#onMessage);
    document.addEventListener('fullscreenchange', this.#onFullscreen);
    this.#media = window.matchMedia?.(MOBILE_QUERY);
    this.#media?.addEventListener?.('change', this.#onMedia);
    this.#renderControls();
    this.#renderPoster();
    this.#renderMode();
    this.#relayout();
    this.#tickClock();
    if (typeof ResizeObserver === 'function') {
      this.#resize = new ResizeObserver(() => this.#applyScale());
      this.#resize.observe(this);
    }
    this.#setupAutoplay();
  }

  disconnectedCallback(): void {
    this.#connected = false;
    window.removeEventListener('message', this.#onMessage);
    document.removeEventListener('fullscreenchange', this.#onFullscreen);
    this.#media?.removeEventListener?.('change', this.#onMedia);
    this.#resize?.disconnect();
    this.#visible?.disconnect();
    clearTimeout(this.#clockTimer);
    this.#teardown();
    this.#closeOverlay(); // unlocks page scroll; there is nothing left to focus
    this.#state = 'idle';
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (!this.#connected || old === value) return;
    if (name === 'src') {
      this.stop();
      this.#buffer = this.#bufferUrl = this.#manifest = undefined;
    } else if (
      name === 'device' ||
      name === 'color' ||
      name === 'scale' ||
      name === 'nav' ||
      name === 'look'
    )
      this.#relayout();
    else if (name === 'controls') this.#renderControls();
    else if (name === 'poster') this.#renderPoster();
    else if (name === 'autoplay') this.#setupAutoplay();
  }

  // ---------- public API ----------

  /** Starts loading if idle (also from `ended` or `error`). */
  async start(): Promise<void> {
    if (this.#state === 'loading' || this.#state === 'running') return;
    const token = ++this.#token;
    // Phone/tablet mode: everything from here on (loading ring, iframe, cards) is in the overlay.
    if (this.#mobile && !this.#overlayOpen) this.#openOverlay();
    this.#go('start');
    this.#hideCard();
    this.#showLoading(true);
    try {
      this.#origin = this.#checkRuntimeOrigin();
      const src = parseSrc(this.getAttribute('src'), document.baseURI);
      if (src.kind === 'hosted')
        throw new PlayerError('unsupported-src', "Hosted demos aren't available yet.");
      if (src.kind === 'invalid')
        throw new PlayerError('fetch-failed', 'The src attribute is missing or invalid.');
      if (!this.#buffer || this.#bufferUrl !== src.url) {
        const buffer = await fetchFile(src.url, (loaded, total) => this.#progress(loaded, total));
        // Read before the iframe exists: it decides allow="camera" (M1.5-b), and the file's
        // device and look are known for the first runtime.load (replaced by runtime.loaded's).
        const manifest = await readManifest(buffer);
        if (token !== this.#token) return;
        this.#buffer = buffer;
        this.#bufferUrl = src.url;
        this.#camera = webcamEnabled(manifest);
        this.#manifest = manifest ? manifestInfo(manifest) : undefined;
      }
      this.#createIframe();
      await this.#waitFor('runtime.ready', READY_TIMEOUT_MS);
      await this.#load(token);
    } catch (err) {
      if (token === this.#token) this.#fail(err);
    }
  }

  /** Sends `system.reset`; the next `runtime.ready` acknowledges it and gets a new session. */
  async restart(): Promise<void> {
    if (this.#state !== 'running') return this.start();
    const token = ++this.#token;
    this.#go('restart');
    this.#closeModal();
    this.#showLoading(true);
    clearTimeout(this.#sessionTimer);
    this.#post('system.reset', {});
    try {
      try {
        await this.#waitFor('runtime.ready', RESTART_TIMEOUT_MS);
      } catch (err) {
        if (token !== this.#token) return;
        if (this.#port) throw err; // new tab: there is no iframe to re-create
        // No acknowledgement: start over with a new iframe (a new one, never a moved one).
        this.#removeIframe();
        this.#createIframe();
        await this.#waitFor('runtime.ready', READY_TIMEOUT_MS);
      }
      await this.#load(token);
    } catch (err) {
      if (token === this.#token) this.#fail(err);
    }
  }

  /** Removes the iframe and returns to the poster (closing the overlay in phone/tablet mode). */
  stop(): void {
    const wasRunning = this.#state === 'running';
    const seconds = this.#seconds();
    this.#teardown();
    this.#go('stop');
    this.#hideCard();
    this.#showLoading(false);
    const returnFocus = this.#closeOverlay();
    this.#q('.poster').hidden = false;
    this.#renderMode();
    if (returnFocus?.isConnected) returnFocus.focus();
    if (wasRunning) this.#emit('end', { reason: 'user', seconds });
  }

  navigate(path: string): void {
    if (this.#state === 'running' && isAppPath(path)) this.#post('system.navigate', { path });
  }

  /** Changes the frame and iframe size without reloading the app. */
  setDevice(key: string): void {
    if (key !== 'none' && !isDeviceKey(key)) return;
    this.#deviceOverride = key;
    this.#relayout();
    this.#renderControls();
  }

  // ---------- runtime handshake ----------

  #checkRuntimeOrigin(): string {
    const origin = parseRuntimeOrigin(this.getAttribute('runtime-origin'));
    if (origin === null) {
      console.error('[tapframe] runtime-origin must be an http(s) URL.');
      throw new PlayerError('same-origin-runtime', 'Invalid runtime-origin.');
    }
    if (origin === location.origin) {
      // The iframe gets allow-same-origin; on the page's own origin that would give the demo the page.
      console.error(
        '[tapframe] runtime-origin must not be the page origin. Serve the runtime from its own origin (e.g. http://localhost:4281).',
      );
      throw new PlayerError('same-origin-runtime', 'runtime-origin equals the page origin.');
    }
    return origin;
  }

  #createIframe(): void {
    if (this.#iframe) return;
    const f = document.createElement('iframe');
    f.title = 'Tapframe demo';
    f.setAttribute('sandbox', SANDBOX);
    if (this.#camera) f.setAttribute('allow', 'camera');
    f.src = `${this.#origin}/runtime.html?v=${encodeURIComponent(PLAYER_VERSION)}`;
    // Created in place (in the overlay in phone/tablet mode) and never moved: moving reloads it.
    this.#s('.viewport').append(f);
    this.#iframe = f;
  }

  #removeIframe(): void {
    this.#iframe?.remove();
    this.#iframe = undefined;
  }

  /** Window messages are accepted only from the iframe; the new tab talks only over #port. */
  #target(): Window | null {
    return this.#iframe?.contentWindow ?? null;
  }

  #send(data: Envelope, transfer: Transferable[] = []): void {
    if (this.#port) this.#port.postMessage(data, transfer);
    else this.#target()?.postMessage(data, this.#origin, transfer);
  }

  #post(type: string, payload: unknown, transfer: Transferable[] = []): void {
    this.#send(envelope(type, payload), transfer);
  }

  #waitFor(type: Waiter['type'], ms: number): Promise<Record<string, unknown>> {
    this.#clearWaiter();
    return new Promise((resolve, reject) => {
      this.#waiter = { type, resolve, reject };
      this.#waitTimer = setTimeout(() => {
        this.#waiter = undefined;
        reject(new PlayerError('runtime-timeout', `No ${type} within ${ms / 1000} s.`));
      }, ms);
    });
  }

  #clearWaiter(): void {
    clearTimeout(this.#waitTimer);
    this.#waiter = undefined;
  }

  /** Posts `runtime.load` with a new session and a copy of the file, then waits for `runtime.loaded`. */
  async #load(token: number): Promise<void> {
    const device = this.#deviceKey();
    const file = this.#buffer!.slice(0);
    const startPath = this.getAttribute('start-path');
    const loadedP = this.#waitFor('runtime.loaded', LOADED_TIMEOUT_MS);
    this.#post(
      'runtime.load',
      {
        file,
        sessionId: newSessionId(),
        device: device === 'none' ? this.#fallbackDevice() : device,
        platformLook: this.#look(),
        ...(isAppPath(startPath) ? { startPath } : {}),
      },
      [file],
    );
    const loaded = await loadedP;
    if (token !== this.#token) return;
    this.#manifest = manifestInfo(loaded.manifest as Record<string, unknown>);
    this.#relayout();
    this.#renderPoster();
    this.#go('loaded');
    this.#showLoading(false);
    this.#s('.poster').hidden = true;
    this.#startedAt = Date.now();
    this.#startSessionTimer();
    this.#resolveReady();
    this.#emit('ready', {});
    this.#emit('start', {});
  }

  #onMessage = (e: MessageEvent): void =>
    this.#handle(acceptMessage(e, this.#target(), this.#origin));

  #handle(msg: Incoming | null): void {
    if (!msg) return;
    const w = this.#waiter;
    if (msg.type === 'runtime.ready' || msg.type === 'runtime.loaded') {
      if (w?.type === msg.type) {
        this.#clearWaiter();
        w.resolve(msg.payload);
      } else if (msg.type === 'runtime.ready' && this.#state === 'running') {
        // The runtime page loaded again on its own (e.g. a full reload inside the app): new session.
        void this.#restartAfterReady();
      }
      return;
    }
    if (msg.type === 'runtime.error') {
      const err = new PlayerError(toErrorCode(msg.payload.code), String(msg.payload.message));
      if (w) {
        this.#clearWaiter();
        w.reject(err);
      } else this.#fail(err);
      return;
    }
    if (this.#state === 'running') this.#act(msg);
  }

  /** A `runtime.ready` arrived while running: treat it as a reset acknowledgement. */
  async #restartAfterReady(): Promise<void> {
    const token = ++this.#token;
    this.#go('restart');
    this.#closeModal();
    clearTimeout(this.#sessionTimer);
    try {
      await this.#load(token);
    } catch (err) {
      if (token === this.#token) this.#fail(err);
    }
  }

  // ---------- acting out bridge messages ----------

  #act(msg: Incoming): void {
    const p = msg.payload;
    const layer = this.#s('.layer');
    const insets = this.#insets();
    switch (msg.type) {
      case 'app.started':
      case 'app.route':
        this.#emit('screen', { path: p.path });
        break;
      case 'haptics.impact':
      case 'haptics.notify':
        this.#haptic();
        break;
      case 'notification.show':
        showBanner(
          layer,
          insets,
          p.title as string,
          p.body as string,
          p.icon as string | undefined,
        );
        break;
      case 'toast.show':
        showToast(layer, insets, p.text as string);
        break;
      case 'location.icon':
        this.#q('.loc').classList.toggle('on', p.active === true);
        break;
      case 'camera.capture':
        void flash(layer).then(() => this.#reply(msg, { ok: true }));
        break;
      case 'share.open':
        this.#openModal(msg, shareSheet(layer, insets, p), (action) => ({ action }));
        break;
      case 'purchase.sheet':
        this.#openModal(
          msg,
          purchaseSheet(layer, insets, p as { title: string; price: string }),
          (result) => ({
            result,
          }),
        );
        break;
      case 'biometric.prompt':
        this.#openModal(
          msg,
          biometricDialog(layer, this.#look(), p.reason as string),
          (success) => ({
            success,
          }),
        );
        break;
      // analytics.event: forwarded to hosted analytics later; ignored here.
    }
  }

  /** One sheet or dialog at a time: a new request dismisses the open one (which replies with its cancel value). */
  #openModal<T>(request: Incoming, modal: Modal<T>, toPayload: (v: T) => unknown): void {
    this.#closeModal();
    this.#modal = { modal: modal as Modal<unknown>, request };
    void modal.result.then((value) => {
      if (this.#modal?.modal === (modal as Modal<unknown>)) this.#modal = undefined;
      this.#reply(request, toPayload(value));
    });
  }

  #closeModal(): void {
    const m = this.#modal;
    this.#modal = undefined;
    m?.modal.cancel();
  }

  #reply(request: Incoming, payload: unknown): void {
    if (this.#state !== 'running') return;
    this.#send(replyTo(request, payload));
  }

  #haptic(): void {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      const icon = this.#q('.vib');
      icon.classList.add('on');
      setTimeout(() => icon.classList.remove('on'), VIBRATE_ICON_MS);
      return;
    }
    const stage = this.#q(this.#overlayOpen ? '.oscreen' : '.stage');
    stage.classList.remove('shaking');
    void stage.offsetWidth; // restart the animation
    stage.classList.add('shaking');
    setTimeout(() => stage.classList.remove('shaking'), SHAKE_MS);
  }

  // ---------- session timer, errors, teardown ----------

  #startSessionTimer(): void {
    clearTimeout(this.#sessionTimer);
    const test = this.__testSessionMs;
    const ms =
      typeof test === 'number' && test > 0 && isLocalOrigin(this.#origin)
        ? test
        : (this.#manifest?.maxMinutes ?? 10) * 60_000;
    this.#sessionTimer = setTimeout(() => {
      const seconds = this.#seconds();
      this.#teardown();
      this.#go('end');
      this.#showCard('Demo ended', 'Restart', () => void this.start());
      this.#emit('end', { reason: 'timeout', seconds });
    }, ms);
  }

  #fail(err: unknown): void {
    const code: ErrorCode = err instanceof PlayerError ? err.code : 'fetch-failed';
    const message = err instanceof Error ? err.message : String(err);
    this.#teardown();
    this.#go('fail');
    this.#showLoading(false);
    const { text, action } = ERRORS[code];
    if (action === 'retry') this.#showCard(text, 'Retry', () => void this.start());
    // The fallback is offered only where its channel can be secured (SEC-R11).
    else if (action === 'new-tab' && typeof MessageChannel === 'function')
      this.#showCard(text, 'Open demo in a new tab', () => this.#openNewTab());
    else this.#showCard(text);
    this.#emit('error', { code, message });
  }

  /**
   * sw-unavailable fallback (SEC-R11). The tab says hello with `runtime.connect`; we answer with a
   * MessagePort, the tab severs `window.opener` and runs the runtime in a frame, and from then on
   * everything goes over the port. We never post to the tab's window again, so no message event in
   * the tab carries a reference to this page.
   */
  #openNewTab(): void {
    this.#teardown(); // bumps the token, so take ours after it
    const token = ++this.#token;
    // Not `noopener`: the tab needs `opener` once, to receive the port. It is our runtime origin.
    const popup = window.open(
      `${this.#origin}/runtime.html?v=${encodeURIComponent(PLAYER_VERSION)}`,
      '_blank',
    );
    if (!popup) return this.#fail(new PlayerError('sw-unavailable', 'The new tab was blocked.'));
    this.#popup = popup;
    this.#go('start');
    this.#showCard('The demo is open in a new tab.');
    void this.#runInTab(popup, token).catch((err: unknown) => {
      if (token === this.#token) this.#fail(err);
    });
  }

  async #runInTab(popup: Window, token: number): Promise<void> {
    const port = await this.#connectTab(popup, token);
    if (token !== this.#token) return port.close();
    this.#port = port;
    port.onmessage = (e: MessageEvent) => this.#handle(parseIncoming(e.data));
    await this.#waitFor('runtime.ready', READY_TIMEOUT_MS);
    await this.#load(token);
    if (token === this.#token) this.#showCard('The demo is open in a new tab.');
  }

  #connectTab(popup: Window, token: number): Promise<MessagePort> {
    return new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        window.removeEventListener('message', onHello);
      };
      const timer = setTimeout(() => {
        done();
        reject(new PlayerError('runtime-timeout', 'The new tab did not connect.'));
      }, READY_TIMEOUT_MS);
      const onHello = (e: MessageEvent) => {
        if (token !== this.#token) return done();
        if (acceptMessage(e, popup, this.#origin)?.type !== 'runtime.connect') return;
        done();
        const { port1, port2 } = new MessageChannel();
        popup.postMessage(envelope('runtime.connect', { camera: this.#camera }), this.#origin, [
          port2,
        ]);
        resolve(port1);
      };
      window.addEventListener('message', onHello);
    });
  }

  #teardown(): void {
    this.#token++;
    this.#clearWaiter();
    clearTimeout(this.#sessionTimer);
    this.#closeModal();
    for (const layer of this.#root.querySelectorAll('.layer')) layer.replaceChildren();
    this.#q('.loc').classList.remove('on');
    this.#removeIframe();
    if (this.#port) {
      // The tab severed its opener, so only it can close itself.
      this.#port.postMessage(envelope('runtime.close', {}));
      this.#port.close();
      this.#port = undefined;
    } else this.#popup?.close(); // not connected yet: the opener relationship still exists
    this.#popup = null;
  }

  #go(t: Transition): void {
    this.#state = nextState(this.#state, t) ?? this.#state;
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  #seconds(): number {
    return this.#startedAt ? Math.round((Date.now() - this.#startedAt) / 1000) : 0;
  }

  // ---------- rendering ----------

  #deviceKey(): string {
    return (
      this.#deviceOverride ?? resolveDevice(this.getAttribute('device'), this.#manifest?.device)
    );
  }

  #fallbackDevice(): string {
    return isDeviceKey(this.#manifest?.device) ? this.#manifest.device : DEFAULT_DEVICE;
  }

  /**
   * The `look` attribute wins. Otherwise a phone chosen on the page (the `device` attribute,
   * `setDevice()` or the device menu) brings its own look, so one build plays as any phone.
   * Otherwise the file's look, as built.
   */
  #look(): 'android' | 'ios' {
    const look = parseLook(this.getAttribute('look'));
    if (look) return look;
    const attr = this.getAttribute('device')?.trim();
    const chosen = this.#deviceOverride ?? (isDeviceKey(attr) ? attr : undefined);
    if (chosen && chosen !== 'none') return devices[chosen]!.look;
    return this.#manifest?.look ?? devices[this.#fallbackDeviceFor()]!.look;
  }

  #fallbackDeviceFor(): string {
    const key = this.#deviceKey();
    return key === 'none' ? this.#fallbackDevice() : key;
  }

  #insets(): { top: number; bottom: number } {
    if (this.#overlayOpen) return { top: 0, bottom: 0 }; // no status or bottom bar in the overlay
    const l = this.#layout;
    return l && !l.rotated ? { top: l.statusBar, bottom: l.bottomBar } : { top: 0, bottom: 0 };
  }

  #relayout(): void {
    const key = this.#deviceKey();
    const framed = key !== 'none';
    const preset = devices[this.#fallbackDeviceFor()]!;
    // Android 3-button nav bar (M1.5-a): a taller bottom bar, so a shorter iframe.
    const nav3 =
      this.#look() === 'android' && parseNav(this.getAttribute('nav')) === 'three-button';
    const l = layout(
      nav3 ? { ...preset, bottomBar: THREE_BUTTON_BAR } : preset,
      framed,
      this.#rotated,
    );
    this.#layout = l;

    const px = (n: number) => `${n}px`;
    const stage = this.#q('.stage');
    stage.style.width = px(l.stage.w);
    stage.style.height = px(l.stage.h);

    const frame = this.#q('.frame');
    frame.innerHTML = framed ? renderFrameSvg(preset, parseColor(this.getAttribute('color'))) : '';
    frame.style.transform =
      framed && l.rotated ? `translateY(${preset.frameWidth}px) rotate(-90deg)` : '';

    const screen = this.#q('.screen');
    Object.assign(screen.style, {
      left: px(l.screen.x),
      top: px(l.screen.y),
      width: px(l.screen.w),
      height: px(l.screen.h),
      borderRadius: framed ? px(preset.cornerRadius) : '0',
    });
    screen.classList.toggle('rotated', l.rotated);
    for (const s of [screen, this.#q('.oscreen')]) {
      s.classList.toggle('ios', this.#look() === 'ios');
      s.classList.toggle('android', this.#look() === 'android');
    }
    screen.classList.toggle('nav3', nav3);
    // A short status bar has no notch to clear (iPhone SE: 20 px), so no iOS top padding (M1.13-g).
    screen.classList.toggle('compact', preset.statusBar <= 24);

    this.#q('.status').style.height = px(l.statusBar);
    Object.assign(this.#q('.viewport').style, {
      left: px(l.iframe.x),
      top: px(l.iframe.y),
      width: px(l.iframe.w),
      height: px(l.iframe.h),
    });
    const bottom = this.#q('.bottom');
    bottom.style.height = l.rotated ? '' : px(l.bottomBar);
    bottom.style.width = l.rotated ? px(l.bottomBar) : '';
    bottom.hidden = l.bottomBar === 0;

    // Status bar colours come from the manifest; assigned through the CSSOM (invalid values are ignored).
    const sb = this.#manifest?.statusBar;
    const fg = sb?.style === 'light-content' ? '#fff' : '#000';
    for (const bar of [this.#q('.status'), bottom]) {
      bar.style.background = '';
      bar.style.background = sb?.background ?? '#fff';
      bar.style.color = fg;
    }
    this.#applyScale();
  }

  #onFullscreen = (): void => this.#applyScale();

  #applyScale(): void {
    const l = this.#layout;
    if (!l) return;
    const fullscreen = document.fullscreenElement === this;
    const scaleAttr = parseScale(this.getAttribute('scale'));
    const box = this.#q('.box');
    const host = {
      w: box.clientWidth || this.clientWidth,
      h: fullscreen ? this.clientHeight - this.#q('.controls').offsetHeight : 0,
    };
    const { scale, height } = computeScale(l.stage, host, scaleAttr, fullscreen);
    this.#q('.scaler').style.transform = `scale(${scale})`;
    box.style.height = `${height}px`;
    box.style.width = scaleAttr === 'fit' ? '' : `${l.stage.w * scale}px`;
  }

  #tickClock(): void {
    const now = new Date();
    this.#q('.clock').textContent = formatClock(now);
    clearTimeout(this.#clockTimer);
    this.#clockTimer = setTimeout(() => this.#tickClock(), msToNextMinute(now));
  }

  #renderPoster(): void {
    const poster = this.getAttribute('poster');
    for (const img of this.#root.querySelectorAll<HTMLImageElement>('.poster img, .mcard img')) {
      if (poster) img.src = new URL(poster, document.baseURI).href;
      else img.removeAttribute('src');
    }
    const name = this.#manifest?.name ?? '';
    for (const el of this.#root.querySelectorAll('.name')) el.textContent = name;
    this.#q('.overlay').setAttribute('aria-label', name ? `${name} demo` : 'Demo');
    const off = parseAutoplay(this.getAttribute('autoplay')) === 'off';
    this.#q('.play').hidden = off;
    this.#q('.open').hidden = off;
  }

  #setupAutoplay(): void {
    this.#visible?.disconnect();
    this.#renderPoster();
    if (parseAutoplay(this.getAttribute('autoplay')) !== 'visible') return;
    if (typeof IntersectionObserver !== 'function') return; // falls back to the play button
    this.#visible = new IntersectionObserver(
      (entries) => {
        // Phones and tablets open the overlay only on a tap (M3.1-b); keep watching in case the
        // mode changes back to the frame.
        if (this.#mobile) return;
        if (entries.some((e) => e.isIntersecting) && this.#state === 'idle') {
          this.#visible?.disconnect();
          void this.start();
        }
      },
      { threshold: 0.3 },
    );
    this.#visible.observe(this);
  }

  #showLoading(on: boolean): void {
    const poster = this.#s('.poster');
    poster.classList.toggle('loading', on);
    if (on) {
      poster.hidden = false;
      this.#progress(0, undefined);
    }
  }

  #progress(loaded: number, total: number | undefined): void {
    const ring = this.#s<SVGElement>('.ring');
    const bar = this.#s<SVGCircleElement>('.ring .bar');
    ring.classList.toggle('indeterminate', !total);
    const fraction = total ? Math.min(1, loaded / total) : 0.25;
    bar.setAttribute('stroke-dashoffset', String(188.5 * (1 - fraction)));
    if (total) ring.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
    else ring.removeAttribute('aria-valuenow');
  }

  #cardHandler?: () => void;

  #showCard(text: string, action?: string, onAction?: () => void): void {
    const card = this.#s('.card');
    card.hidden = false;
    this.#s('.card .msg').textContent = text;
    const button = this.#s<HTMLButtonElement>('.card .action');
    button.hidden = !action;
    button.textContent = action ?? '';
    this.#cardHandler = onAction;
    this.#s('.poster').hidden = true;
  }

  #hideCard(): void {
    for (const card of this.#root.querySelectorAll<HTMLElement>('.card')) card.hidden = true;
    this.#cardHandler = undefined;
  }

  // ---------- phones and tablets (M3.1) ----------

  /** The active screen's element: the overlay's while it is open, otherwise the frame's. */
  #s<T extends Element = HTMLElement>(sel: string): T {
    return this.#q(this.#overlayOpen ? '.oscreen' : '.screen').querySelector(sel) as T;
  }

  #onMedia = (): void => this.#renderMode();

  /**
   * Poster card or frame. Decided only while idle (M3.1-a): a framed demo or an open overlay keeps
   * its mode until it is stopped, so the iframe never has to move (rotating a phone past 600 px).
   */
  #renderMode(): void {
    if (this.#state !== 'idle' || this.#overlayOpen) return;
    this.#mobile = this.#media?.matches === true;
    this.#q('.box').hidden = this.#mobile;
    this.#q('.controls').classList.toggle('off', this.#mobile);
    this.#q('.mcard').hidden = !this.#mobile;
    if (!this.#mobile) this.#applyScale();
  }

  #openOverlay(): void {
    if (!this.#returnFocus) {
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      this.#returnFocus = active as HTMLElement | null;
    }
    this.#overlayOpen = true;
    lockScroll(document);
    this.#q<HTMLDialogElement>('.overlay').showModal();
    this.#q<HTMLButtonElement>('.overlay .close').focus();
  }

  /** Closes the overlay and unlocks page scroll; returns the element that should get focus back. */
  #closeOverlay(): HTMLElement | null | undefined {
    if (!this.#overlayOpen) return undefined;
    this.#overlayOpen = false;
    const dialog = this.#q<HTMLDialogElement>('.overlay');
    if (dialog.open) dialog.close();
    unlockScroll(document);
    const returnFocus = this.#returnFocus;
    this.#returnFocus = undefined;
    return returnFocus;
  }

  #cardAction(): void {
    this.#cardHandler?.();
  }

  #renderControls(): void {
    const bar = this.#q('.controls');
    const controls = parseControls(this.getAttribute('controls'));
    bar.replaceChildren();
    bar.hidden = controls.length === 0;
    for (const c of controls) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = c;
      b.setAttribute('aria-label', CONTROL_LABELS[c]);
      b.title = CONTROL_LABELS[c];
      b.innerHTML = ICONS[c]; // static markup
      b.addEventListener('click', () => this.#control(c, b));
      bar.append(b);
    }
  }

  /** 3-button nav bar: back → `system.back`; home → `system.navigate` to the start path. */
  #navBack(): void {
    if (this.#state === 'running') this.#post('system.back', {});
  }

  #navHome(): void {
    const attr = this.getAttribute('start-path');
    this.navigate(isAppPath(attr) ? attr : (this.#manifest?.startPath ?? '/'));
  }

  #control(c: Control, button: HTMLButtonElement): void {
    if (c === 'restart') void this.restart();
    else if (c === 'back') this.#navBack();
    else if (c === 'rotate') {
      this.#rotated = !this.#rotated;
      button.setAttribute('aria-pressed', String(this.#rotated));
      this.#relayout();
    } else if (c === 'device') this.#toggleDeviceMenu(button);
    else if (document.fullscreenElement === this) void document.exitFullscreen();
    else void this.requestFullscreen?.().catch(() => undefined);
  }

  #toggleDeviceMenu(button: HTMLButtonElement): void {
    const bar = this.#q('.controls');
    const open = bar.querySelector('.menu');
    if (open) {
      open.remove();
      button.setAttribute('aria-expanded', 'false');
      return;
    }
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    const current = this.#deviceKey();
    for (const key of [...Object.keys(devices), 'none']) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(key === current));
      item.textContent = key === 'none' ? 'No frame' : key;
      item.addEventListener('click', () => {
        menu.remove();
        button.setAttribute('aria-expanded', 'false');
        this.setDevice(key);
      });
      menu.append(item);
    }
    bar.append(menu);
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'true');
    (menu.querySelector('[aria-checked=true]') as HTMLElement | null)?.focus();
  }
}
