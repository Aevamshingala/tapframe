// New-tab fallback (spec › Bridge messages › New-tab fallback, SEC-R11). `runtime.html` opened as a
// top-level tab becomes a shell: it takes a MessagePort from the player, severs `window.opener`
// before any demo code runs, then runs the normal runtime in a same-origin iframe and relays
// bridge messages between that iframe and the port. Demo code never gets a reference to the host
// page, so it can't navigate it (reverse tabnabbing).
import { envelope } from './messages.js';

export const TAB_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-forms';
export const CONNECT_TIMEOUT_MS = 10_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;

/** The player's `runtime.connect` answer: an envelope with one transferred port. */
function connectRequest(e: MessageEvent): { port: MessagePort; camera: boolean } | null {
  const d: unknown = e.data;
  if (!isObj(d) || d.tapframe !== 1 || d.type !== 'runtime.connect' || 'replyTo' in d) return null;
  if (typeof d.id !== 'string' || d.id === '' || !isObj(d.payload) || e.ports.length !== 1)
    return null;
  return { port: e.ports[0]!, camera: d.payload.camera === true };
}

/** Buffers to pass on with a relayed message (the file in `runtime.load`). */
function transferables(d: unknown): Transferable[] {
  return isObj(d) && isObj(d.payload) && d.payload.file instanceof ArrayBuffer
    ? [d.payload.file]
    : [];
}

export function runTabShell(win: Window, frameSrc: string, timeoutMs = CONNECT_TIMEOUT_MS): void {
  // The only reference to the player window. Dropped (and the opener severed) once connected.
  let opener = win.opener as Window | null;
  const sever = () => {
    win.removeEventListener('message', onConnect);
    clearTimeout(timer);
    opener = null;
    win.opener = null;
  };
  const onConnect = (e: MessageEvent) => {
    if (!opener || e.source !== opener) return;
    const request = connectRequest(e);
    if (!request) return;
    sever();
    if (win.opener !== null) {
      // The relationship couldn't be severed: don't run the demo here.
      request.port.postMessage(
        envelope('runtime.error', {
          code: 'sw-unavailable',
          message: 'The new tab could not be isolated from the page.',
        }),
      );
      request.port.close();
      return;
    }
    relay(win, request.port, request.camera, frameSrc);
  };
  const timer = setTimeout(() => {
    sever();
    win.document.body.textContent = 'This page runs Tapframe demos inside a player.';
  }, timeoutMs);
  win.addEventListener('message', onConnect);
  // No data in this message, so any opener may receive it.
  opener?.postMessage(envelope('runtime.connect', {}), '*');
}

function relay(win: Window, port: MessagePort, camera: boolean, frameSrc: string): void {
  const doc = win.document;
  const frame = doc.createElement('iframe');
  frame.title = 'Tapframe demo';
  frame.setAttribute('sandbox', TAB_SANDBOX);
  frame.setAttribute('allow', camera ? 'camera' : "camera 'none'");
  Object.assign(frame.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    border: '0',
  });
  frame.src = frameSrc;
  const origin = win.location.origin;
  port.onmessage = (e) => {
    if (isObj(e.data) && e.data.tapframe === 1 && e.data.type === 'runtime.close') {
      // The player stopped. It can't close this tab itself any more (no opener relationship).
      frame.remove();
      doc.body.textContent = 'The demo has ended. You can close this tab.';
      port.close();
      win.close();
      return;
    }
    try {
      frame.contentWindow?.postMessage(e.data, origin, transferables(e.data));
    } catch {
      // not cloneable: drop it
    }
  };
  win.addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || e.origin !== origin) return;
    try {
      port.postMessage(e.data);
    } catch {
      // not cloneable: drop it
    }
  });
  doc.body.append(frame);
}
