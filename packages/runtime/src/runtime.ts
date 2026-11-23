// runtime.js: spec › Runtime origin › Session flow, steps 2–8.
import { envelope, parseLoadRequest, startUrl, type LoadRequest } from './lib/messages.js';
import { runTabShell } from './lib/tab-shell.js';
import { toRuntimeError, unpackSession, type RuntimeErrorCode } from './lib/unpack.js';

declare const __RUNTIME_VERSION__: string;

/** The player. A top-level runtime page never talks to `window.opener` (SEC-R11): it is a tab shell. */
const parentWindow: Window | null = window.parent !== window ? window.parent : null;
const params = new URLSearchParams(location.search);
/** Origin of the page that sent `runtime.load`; replies with data go only there (SEC-R5). */
let replyOrigin: string | undefined;
let loading = false;

function post(type: string, payload: unknown, targetOrigin = replyOrigin ?? '*') {
  parentWindow?.postMessage(envelope(type, payload), targetOrigin);
}

function fail(code: RuntimeErrorCode, message: string) {
  post('runtime.error', { code, message });
}

function waitForController(ms: number): Promise<boolean> {
  if (navigator.serviceWorker.controller) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      { once: true },
    );
  });
}

/** Sends a message to the controlling worker and waits for its reply on a MessageChannel. */
function askWorker<T>(message: unknown, transfer: Transferable[] = [], ms = 30_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const controller = navigator.serviceWorker.controller;
    if (!controller) return reject(new Error('no service worker'));
    const channel = new MessageChannel();
    const timer = setTimeout(() => reject(new Error('service worker timeout')), ms);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(e.data as T);
    };
    controller.postMessage(message, [channel.port2, ...transfer]);
  });
}

async function start() {
  if (!parentWindow) {
    if (window.opener) {
      // New-tab fallback: this tab hosts the runtime in a frame, relayed over a MessagePort.
      runTabShell(window, `/runtime.html?v=${encodeURIComponent(params.get('v') ?? '')}`);
      return;
    }
    document.body.textContent = 'This page runs Tapframe demos inside a player.';
    return;
  }
  if (!('serviceWorker' in navigator))
    return fail('sw-unavailable', 'Service workers are not available.');
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const registration = await navigator.serviceWorker.ready;
    let controlled = await waitForController(1500);
    if (!controlled && registration.active) {
      // Step 2: Firefox doesn't control a repeat visit on its own (Spike 3).
      registration.active.postMessage({ type: 'claim' });
      controlled = await waitForController(1500);
    }
    if (!controlled) {
      if (!params.has('r')) {
        params.set('r', '1');
        location.replace(`/runtime.html?${params}`);
        return;
      }
      return fail('sw-unavailable', 'The service worker did not take control.');
    }
  } catch {
    return fail('sw-unavailable', 'The service worker could not be registered.');
  }
  // Step 8: drop sessions older than 2 h. A failure here must not block the demo.
  await askWorker({ type: 'cleanup' }, [], 5000).catch(() => undefined);
  // No data in this message, so any parent may receive it.
  post('runtime.ready', { runtimeVersion: __RUNTIME_VERSION__ }, '*');
}

window.addEventListener('message', (e) => {
  if (e.source !== parentWindow || loading) return;
  const request = parseLoadRequest(e.data);
  if (request === null) return;
  replyOrigin = e.origin === 'null' ? '*' : e.origin;
  if ('error' in request) return fail('unsupported-format', request.error);
  loading = true;
  void load(request);
});

async function load(request: LoadRequest) {
  performance.mark('tapframe:load-start');
  let session;
  try {
    session = await unpackSession(new Uint8Array(request.file));
  } catch (error) {
    loading = false;
    const { code, message } = toRuntimeError(error);
    return fail(code, message);
  }
  const unzipHashMs = Math.round(
    performance.measure('tapframe:unzip-hash', 'tapframe:load-start').duration,
  );

  const files: Record<string, ArrayBuffer> = {};
  const transfer: ArrayBuffer[] = [];
  for (const [path, bytes] of session.files) {
    const own =
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes
        : bytes.slice();
    files[path] = own.buffer as ArrayBuffer;
    transfer.push(own.buffer as ArrayBuffer);
  }

  performance.mark('tapframe:cache-write-start');
  const result = await askWorker<{ ok: boolean; error?: string }>(
    {
      type: 'session.files',
      sessionId: request.sessionId,
      manifest: session.manifest,
      files,
      device: request.device,
      platformLook: request.platformLook,
      playerOrigin: replyOrigin ?? '*',
      unzipHashMs,
    },
    transfer,
  ).catch((error: unknown) => ({ ok: false, error: String(error) }));
  performance.measure('tapframe:cache-write', 'tapframe:cache-write-start');
  if (!result.ok) {
    loading = false;
    return fail(
      'sw-unavailable',
      `The demo could not be stored (${result.error ?? 'unknown error'}).`,
    );
  }

  post('runtime.loaded', { manifest: session.manifest });
  location.replace(
    startUrl(location.origin, request.startPath ?? session.manifest.startPath, request.sessionId),
  );
}

void start();
