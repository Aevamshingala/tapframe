import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runTabShell, TAB_SANDBOX } from './tab-shell.js';

const ORIGIN = 'http://localhost:4281';
const SRC = '/runtime.html?v=0.0.0';

type Listener = (e: unknown) => void;

/** A top-level runtime tab: a real document, a fake opener and a recorded `message` listener set. */
function shell(opts: { severable?: boolean } = {}) {
  const d = new JSDOM('<!doctype html><html><body></body></html>', {
    url: `${ORIGIN}/runtime.html?v=0.0.0`,
  });
  const listeners = new Set<Listener>();
  const opener = { postMessage: vi.fn() };
  let openerRef: unknown = opener;
  const win = {
    document: d.window.document,
    location: d.window.location,
    addEventListener: (_t: string, fn: Listener) => listeners.add(fn),
    removeEventListener: (_t: string, fn: Listener) => listeners.delete(fn),
    close: vi.fn(),
    get opener() {
      return openerRef;
    },
    set opener(v: unknown) {
      if (opts.severable !== false) openerRef = v;
    },
  };
  const fire = (e: Record<string, unknown>) => {
    for (const fn of [...listeners]) fn({ ports: [], origin: ORIGIN, ...e });
  };
  const port = () => ({
    postMessage: vi.fn(),
    close: vi.fn(),
    onmessage: null as null | ((e: { data: unknown }) => void),
  });
  const connect = (p = port(), extra: Record<string, unknown> = {}) => {
    fire({
      source: opener,
      origin: 'http://localhost:4280',
      data: { tapframe: 1, type: 'runtime.connect', id: 'c1', payload: {} },
      ports: [p],
      ...extra,
    });
    return p;
  };
  runTabShell(win as unknown as Window, SRC, 1000);
  const frame = () => d.window.document.querySelector('iframe');
  return { win, opener, fire, connect, port, frame, listeners, doc: d.window.document };
}

afterEach(() => vi.useRealTimers());

describe('tab shell (new-tab fallback, SEC-R11)', () => {
  it('says hello to the opener with no data, and waits', () => {
    const s = shell();
    expect(s.opener.postMessage).toHaveBeenCalledTimes(1);
    const [msg, target] = s.opener.postMessage.mock.calls[0]!;
    expect(msg).toMatchObject({ tapframe: 1, type: 'runtime.connect', payload: {} });
    expect(target).toBe('*');
    expect(s.frame()).toBeNull(); // no runtime, so no demo code, before the port arrives
    expect(s.win.opener).toBe(s.opener);
  });

  it('ignores connect messages that are not from the opener, have no port, or are malformed', () => {
    const s = shell();
    const data = { tapframe: 1, type: 'runtime.connect', id: 'c1', payload: {} };
    s.fire({ source: {}, data, ports: [s.port()] }); // another window
    s.fire({ source: s.opener, data, ports: [] }); // no port
    s.fire({ source: s.opener, data, ports: [s.port(), s.port()] }); // two ports
    s.fire({ source: s.opener, data: { ...data, type: 'runtime.load' }, ports: [s.port()] });
    s.fire({ source: s.opener, data: { ...data, replyTo: 'x' }, ports: [s.port()] });
    s.fire({ source: s.opener, data: { ...data, id: '' }, ports: [s.port()] });
    s.fire({ source: s.opener, data: { ...data, payload: null }, ports: [s.port()] });
    expect(s.frame()).toBeNull();
    expect(s.win.opener).toBe(s.opener);
  });

  it('on connect: severs window.opener first, then starts the runtime in a sandboxed frame', () => {
    const s = shell();
    s.connect();
    expect(s.win.opener).toBeNull();
    const f = s.frame()!;
    expect(f.getAttribute('src')).toBe(SRC);
    expect(f.getAttribute('sandbox')).toBe(TAB_SANDBOX);
    expect(f.getAttribute('allow')).toBe("camera 'none'");
    expect(f.title).toBe('Tapframe demo');
    expect(s.listeners.size).toBe(1); // the connect listener is gone; only the relay is left
  });

  it('a second connect is ignored (one port, one frame)', () => {
    const s = shell();
    s.connect();
    s.connect();
    expect(s.doc.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('allow="camera" only when the player says the manifest enables the webcam', () => {
    const s = shell();
    s.connect(s.port(), {
      data: { tapframe: 1, type: 'runtime.connect', id: 'c1', payload: { camera: true } },
    });
    expect(s.frame()!.getAttribute('allow')).toBe('camera');
  });

  it('relays port → frame (to its own origin, transferring the file) and frame → port', () => {
    const s = shell();
    const p = s.connect();
    const win = s.frame()!.contentWindow!;
    const toFrame = vi.spyOn(win, 'postMessage').mockImplementation(() => undefined);
    const file = new ArrayBuffer(4);
    const load = { tapframe: 1, type: 'runtime.load', id: 'l1', payload: { file } };
    p.onmessage!({ data: load });
    expect(toFrame).toHaveBeenCalledWith(load, ORIGIN, [file]);
    p.onmessage!({ data: { tapframe: 1, type: 'system.back', id: 'b1', payload: {} } });
    expect(toFrame).toHaveBeenLastCalledWith(expect.anything(), ORIGIN, []);

    const toast = { tapframe: 1, type: 'toast.show', id: 't1', payload: { text: 'hi' } };
    s.fire({ source: win, data: toast });
    expect(p.postMessage).toHaveBeenCalledWith(toast);
  });

  it('relays only messages from its own frame at its own origin', () => {
    const s = shell();
    const p = s.connect();
    const win = s.frame()!.contentWindow!;
    const data = { tapframe: 1, type: 'toast.show', id: 't1', payload: { text: 'forged' } };
    s.fire({ source: {}, data });
    s.fire({ source: s.opener, data });
    s.fire({ source: win, data, origin: 'http://evil.test' });
    expect(p.postMessage).not.toHaveBeenCalled();
  });

  it('runtime.close from the player ends the demo and closes the tab (not relayed)', () => {
    const s = shell();
    const p = s.connect();
    const toFrame = vi
      .spyOn(s.frame()!.contentWindow!, 'postMessage')
      .mockImplementation(() => undefined);
    p.onmessage!({ data: { tapframe: 1, type: 'runtime.close', id: 'x1', payload: {} } });
    expect(toFrame).not.toHaveBeenCalled();
    expect(s.frame()).toBeNull();
    expect(s.doc.body.textContent).toContain('The demo has ended');
    expect(p.close).toHaveBeenCalled();
    expect(s.win.close).toHaveBeenCalled();
  });

  it('refuses to run the demo when the opener cannot be severed', () => {
    const s = shell({ severable: false });
    const p = s.connect();
    expect(s.frame()).toBeNull();
    expect(p.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'runtime.error',
        payload: expect.objectContaining({ code: 'sw-unavailable' }),
      }),
    );
    expect(p.close).toHaveBeenCalled();
  });

  it('no connect within the timeout: severs the opener and runs nothing', () => {
    vi.useFakeTimers();
    const s = shell();
    vi.advanceTimersByTime(1000);
    expect(s.win.opener).toBeNull();
    expect(s.doc.body.textContent).toContain('inside a player');
    s.connect();
    expect(s.frame()).toBeNull();
  });
});
