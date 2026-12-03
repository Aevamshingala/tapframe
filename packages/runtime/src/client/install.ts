// client.js (spec › Runtime origin › Client script): runs before any app code, from the boot data
// that session.js put in `window.__tapframe_boot`.
import type { Manifest, PlatformLook } from '@tapframe/schema';
import { createBridge, type Bridge } from './bridge.js';
import { fontFaceCss, PHONE_CSS } from './look.js';
import { appPath, installRoutes } from './routes.js';
import { installIndexedDB, installWebStorage } from './storage.js';
import { installTouch } from './touch.js';

export type ClientBoot = {
  sessionId: string;
  manifest: Manifest;
  storage?: { localStorage?: Record<string, string> };
  platformLook?: PlatformLook;
  /** Origin that sent `runtime.load`; `*` when it was opaque. */
  playerOrigin?: string;
};

export type TapframeGlobal = {
  readonly isDemo: true;
  readonly manifest: Manifest | null;
  send: Bridge['send'];
  on: Bridge['on'];
};

const MAX_ERRORS = 20;
const MAX_ERROR_LENGTH = 200;

export function installClient(win: Window, boot: ClientBoot | undefined): TapframeGlobal {
  // Only the parent: in the new-tab fallback that is the tab shell, never `window.opener` (SEC-R11).
  const target = win.parent !== win ? win.parent : null;
  // No boot data means this page isn't a session: still isolate storage, but talk to nobody.
  const bridge = createBridge(boot ? target : null, boot?.playerOrigin ?? '*');
  win.addEventListener('message', (e) => bridge.receive(e));
  const send = bridge.send;

  // 1. Global API.
  const api: TapframeGlobal = Object.freeze({
    isDemo: true,
    manifest: boot?.manifest ?? null,
    send,
    on: bridge.on,
  });
  Object.defineProperty(win, '__tapframe', { value: api, enumerable: true });

  // 2. Storage isolation (SEC-R1).
  installWebStorage(win, boot?.storage?.localStorage);
  const idb = installIndexedDB(win, boot?.sessionId ?? 'none');
  win.addEventListener('pagehide', (e) => {
    if (e.persisted) return;
    void idb.cleanup();
    // Requests from a page being torn down (e.g. its iframe removed) can be dropped, so the worker,
    // which outlives the page, deletes the session's databases too once its connections close.
    win.navigator.serviceWorker?.controller?.postMessage({ type: 'session.ended' });
  });

  // 3. Vibration.
  Object.defineProperty(win.navigator, 'vibrate', {
    configurable: true,
    value: () => (void send('haptics.impact', { style: 'medium' }), true),
  });

  // 4–6. Routes, excluded routes, player commands.
  installRoutes(win, boot?.manifest.exclude ?? [], send, bridge.on);
  bridge.on('system.reset', () => {
    const go = () => win.location.replace('/runtime.html?reset=1');
    // Delete this session's databases first, but never let that block the reset.
    void Promise.race([idb.cleanup(), new Promise((r) => setTimeout(r, 1000))]).then(go, go);
  });

  // 7. Touch emulation.
  installTouch(win, boot?.manifest.framework === 'flutter' ? 'pointer-touch' : 'drag-scroll');

  // 8 + 10. Phone feel and look fonts.
  const style = win.document.createElement('style');
  style.textContent =
    PHONE_CSS + fontFaceCss(boot?.platformLook ?? boot?.manifest.platformLook ?? 'android');
  (win.document.head ?? win.document.documentElement).append(style);

  // 9. Errors and network misses.
  let errors = 0;
  const report = (message: unknown) => {
    if (errors++ >= MAX_ERRORS) return;
    void send('analytics.event', {
      name: 'app.error',
      props: { message: String(message || 'Unknown error').slice(0, MAX_ERROR_LENGTH) },
    });
  };
  win.addEventListener('error', (e) => report(e.message));
  win.addEventListener('unhandledrejection', (e) => {
    const r: unknown = e.reason;
    report(r instanceof Error ? r.message : r);
  });
  win.navigator.serviceWorker?.addEventListener('message', (e) => {
    const d = e.data as { tapframe?: unknown; type?: unknown; payload?: { url?: unknown } } | null;
    if (d?.tapframe !== 1 || d.type !== 'network.miss' || typeof d.payload?.url !== 'string')
      return;
    void send('analytics.event', { name: 'network.miss', props: { url: d.payload.url } });
  });

  // 4. app.started once, when the page has loaded; appBootMs is the app-boot phase (decision 6).
  const started = () => {
    win.performance.mark?.('tapframe:app-started');
    void send('app.started', {
      path: appPath(win.location),
      appBootMs: Math.round(win.performance.now()),
    });
  };
  if (win.document.readyState === 'complete') setTimeout(started, 0);
  else win.addEventListener('load', started, { once: true });

  return api;
}
