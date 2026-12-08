import {
  REPLY_TIMEOUT_MS as SCHEMA_TIMEOUT,
  TIMEOUT_REPLIES as SCHEMA_REPLIES,
} from '@tapframe/schema';
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dbPrefix, dbSession, staleDatabases } from '../lib/idb-names.js';
import { createBridge, REPLY_TIMEOUT_MS, TIMEOUT_REPLIES } from './bridge.js';
import { installClient, type ClientBoot } from './install.js';
import { FONT_ALIASES, fontFaceCss, PHONE_CSS } from './look.js';
import {
  appPath,
  EXCLUDED_TOAST,
  EXCLUDED_TOAST_REPEAT_MS,
  installRoutes,
  isExcluded,
} from './routes.js';
import { cookieJar, installIndexedDB, installWebStorage, memoryStorage } from './storage.js';
import { DRAG_THRESHOLD, installTouch, scrollableAncestor } from './touch.js';

const URL0 = 'http://localhost:4281/app/?__s=sess_A_0123456789ab';
const PLAYER = 'http://localhost:4280';

function dom(url = URL0) {
  return new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url,
    pretendToBeVisual: true,
  });
}
const winOf = (d: JSDOM) => d.window as unknown as Window & typeof globalThis;

afterEach(() => vi.useRealTimers());

// ---------- bridge ----------

describe('bridge', () => {
  const player = () =>
    ({ postMessage: vi.fn() }) as unknown as Window & { postMessage: ReturnType<typeof vi.fn> };
  const reply = (source: unknown, data: unknown, origin = PLAYER) =>
    ({ source, origin, data }) as MessageEvent;

  it('agrees with @tapframe/schema on timeouts and timeout replies', () => {
    expect(REPLY_TIMEOUT_MS).toBe(SCHEMA_TIMEOUT);
    expect(TIMEOUT_REPLIES).toEqual(SCHEMA_REPLIES);
  });

  it('posts envelopes only to the player origin', () => {
    const p = player();
    void createBridge(p, PLAYER).send('toast.show', { text: 'hi' });
    expect(p.postMessage).toHaveBeenCalledWith(
      {
        tapframe: 1,
        type: 'toast.show',
        id: expect.stringMatching(/^[0-9a-f]{24}$/),
        payload: { text: 'hi' },
      },
      PLAYER,
    );
  });

  it('resolves events at once and requests on the reply matched by replyTo', async () => {
    const p = player();
    const b = createBridge(p, PLAYER);
    await expect(b.send('haptics.impact', { style: 'light' })).resolves.toBeUndefined();
    const pending = b.send('share.open', {});
    const id = (p.postMessage.mock.calls[1]![0] as { id: string }).id;
    // Same type but wrong replyTo: ignored (spec: replies matched only by replyTo).
    b.receive(
      reply(p, {
        tapframe: 1,
        type: 'share.open',
        id: 'r0',
        replyTo: 'other',
        payload: { action: 'x' },
      }),
    );
    b.receive(
      reply(p, {
        tapframe: 1,
        type: 'share.open',
        id: 'r1',
        replyTo: id,
        payload: { action: 'shared' },
      }),
    );
    await expect(pending).resolves.toEqual({ action: 'shared' });
  });

  it('times out with the dismissed/cancelled value after 60 s', async () => {
    vi.useFakeTimers();
    const b = createBridge(player(), PLAYER);
    const results = Promise.all(Object.keys(TIMEOUT_REPLIES).map((t) => b.send(t, {})));
    vi.advanceTimersByTime(REPLY_TIMEOUT_MS);
    await expect(results).resolves.toEqual(Object.values(TIMEOUT_REPLIES));
  });

  it('accepts commands only from the player window, at the player origin, with a system.* type', () => {
    const p = player();
    const b = createBridge(p, PLAYER);
    const fn = vi.fn();
    b.on('system.back', fn);
    b.on('haptics.impact', fn);
    const msg = { tapframe: 1, type: 'system.back', id: 'x', payload: {} };
    b.receive(reply({}, msg)); // another window
    b.receive(reply(p, msg, 'https://evil.test')); // another origin
    b.receive(reply(p, { ...msg, tapframe: 2 }));
    b.receive(reply(p, { ...msg, id: '' }));
    b.receive(reply(p, { ...msg, type: 'haptics.impact' })); // not a command
    expect(fn).not.toHaveBeenCalled();
    b.receive(reply(p, msg));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('on() returns an unsubscribe function and one failing handler does not stop others', () => {
    const p = player();
    const b = createBridge(p, '*');
    const ok = vi.fn();
    const off = b.on('system.back', ok);
    b.on('system.back', () => {
      throw new Error('boom');
    });
    const msg = { tapframe: 1, type: 'system.back', id: 'x', payload: {} };
    b.receive(reply(p, msg, 'anything')); // '*' = opaque loader origin: source check only
    off();
    b.receive(reply(p, msg));
    expect(ok).toHaveBeenCalledTimes(1);
  });
});

// ---------- storage isolation (SEC-R1) ----------

describe('memoryStorage', () => {
  it('implements Storage, property access and Object.keys, seeded', () => {
    const s = memoryStorage({ counter: '3' });
    expect(s.getItem('counter')).toBe('3');
    s.setItem('a', 1 as unknown as string);
    expect(s.getItem('a')).toBe('1');
    expect(s.length).toBe(2);
    expect(s.key(1)).toBe('a');
    (s as unknown as Record<string, string>).b = 'x';
    expect(s.getItem('b')).toBe('x');
    expect((s as unknown as Record<string, string>).counter).toBe('3');
    expect(Object.keys(s)).toEqual(['counter', 'a', 'b']);
    expect('b' in s).toBe(true);
    delete (s as unknown as Record<string, string>).b;
    s.removeItem('a');
    expect(s.getItem('missing')).toBeNull();
    s.clear();
    expect(s.length).toBe(0);
  });
});

describe('cookieJar', () => {
  it('sets, reads and expires cookies like document.cookie', () => {
    const jar = cookieJar(() => Date.parse('2026-11-21T00:00:00Z'));
    jar.set('a=1; path=/; SameSite=Lax');
    jar.set(' b = 2 ');
    jar.set('flag');
    expect(jar.get()).toBe('a=1; b=2; flag');
    jar.set('a=3');
    jar.set('b=; max-age=0');
    jar.set('flag; expires=Thu, 01 Jan 1970 00:00:00 GMT');
    jar.set('c=4; expires=Fri, 01 Jan 2100 00:00:00 GMT');
    expect(jar.get()).toBe('a=3; c=4');
    jar.set('');
    expect(jar.get()).toBe('a=3; c=4');
  });
});

describe('installWebStorage', () => {
  it('keeps localStorage, sessionStorage and cookies in memory, never in the real origin storage', () => {
    const d = dom();
    const win = winOf(d);
    const realLocal = win.localStorage;
    const realSession = win.sessionStorage;
    const realCookie = Object.getOwnPropertyDescriptor(win.Document.prototype, 'cookie')!.get!;
    (win as unknown as Record<string, unknown>).cookieStore = { set: vi.fn() };

    installWebStorage(win, { counter: '3' });
    win.localStorage.setItem('secret', 'A');
    win.sessionStorage.setItem('secret', 'A');
    win.document.cookie = 'token=A';

    expect(win.localStorage.getItem('counter')).toBe('3');
    expect(realLocal.getItem('secret')).toBeNull();
    expect(realSession.getItem('secret')).toBeNull();
    expect(win.document.cookie).toBe('token=A');
    expect(realCookie.call(win.document)).toBe('');
    expect(d.cookieJar.getCookieStringSync(URL0)).toBe('');
    // The prototype accessor is replaced too, so it can't be used to reach the real jar.
    expect(
      Object.getOwnPropertyDescriptor(win.Document.prototype, 'cookie')!.get!.call(win.document),
    ).toBe('token=A');
    expect((win as unknown as Record<string, unknown>).cookieStore).toBeUndefined();
  });

  it('gives two sessions separate storage', () => {
    const a = winOf(dom());
    const b = winOf(dom('http://localhost:4281/app/?__s=sess_B_0123456789ab'));
    installWebStorage(a);
    installWebStorage(b);
    a.localStorage.setItem('k', 'A');
    a.document.cookie = 'k=A';
    expect(b.localStorage.getItem('k')).toBeNull();
    expect(b.document.cookie).toBe('');
  });
});

/** Minimal IndexedDB stand-in (jsdom has none): one backing store shared by every "realm". */
function fakeIdb(backing: Map<string, number>, withDatabases = true) {
  class FakeDatabase {
    closed = false;
    constructor(private readonly n: string) {}
    get name() {
      return this.n;
    }
    close() {
      this.closed = true;
    }
  }
  class FakeRequest extends EventTarget {
    result: unknown;
    onsuccess: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onblocked: (() => void) | null = null;
    done(result?: unknown) {
      this.result = result;
      queueMicrotask(() => {
        this.dispatchEvent(new Event('success'));
        this.onsuccess?.();
      });
      return this;
    }
  }
  const opened: FakeDatabase[] = [];
  class FakeFactory {
    open(name: string, version?: number) {
      backing.set(name, version ?? 1);
      const db = new FakeDatabase(name);
      opened.push(db);
      return new FakeRequest().done(db);
    }
    deleteDatabase(name: string) {
      backing.delete(name);
      return new FakeRequest().done();
    }
    databases?() {
      return Promise.resolve([...backing].map(([name, version]) => ({ name, version })));
    }
    cmp() {
      return 0;
    }
  }
  if (!withDatabases) delete FakeFactory.prototype.databases;
  const realm = {
    IDBFactory: FakeFactory,
    IDBDatabase: FakeDatabase,
    indexedDB: new FakeFactory(),
  };
  return { realm: realm as unknown as Window & typeof globalThis, opened };
}

const openDb = (f: IDBFactory, name: string) =>
  new Promise<IDBDatabase>((resolve) => {
    const r = f.open(name);
    r.addEventListener('success', () => resolve(r.result));
  });

describe('installIndexedDB', () => {
  it('stores every database under the session prefix and hides the prefix from the app', async () => {
    const backing = new Map<string, number>();
    const { realm } = fakeIdb(backing);
    installIndexedDB(realm, 'sess_A_0123456789ab');
    const db = await openDb(realm.indexedDB, 'appdb');
    expect([...backing.keys()]).toEqual(['tapframe:sess_A_0123456789ab:appdb']);
    expect(db.name).toBe('appdb');
    expect(await realm.indexedDB.databases()).toEqual([{ name: 'appdb', version: 1 }]);
  });

  it("can't see, open or delete another session's databases", async () => {
    const backing = new Map<string, number>([
      ['tapframe:sess_B_0123456789ab:appdb', 1],
      ['unprefixed', 1],
    ]);
    const { realm } = fakeIdb(backing);
    installIndexedDB(realm, 'sess_A_0123456789ab');
    expect(await realm.indexedDB.databases()).toEqual([]);
    realm.indexedDB.deleteDatabase('appdb');
    await openDb(realm.indexedDB, 'appdb'); // a new, empty database of its own
    expect(backing.has('tapframe:sess_B_0123456789ab:appdb')).toBe(true);
    expect(backing.has('tapframe:sess_A_0123456789ab:appdb')).toBe(true);
    // Calling the prototype method directly is namespaced too.
    realm.IDBFactory.prototype.deleteDatabase.call(realm.indexedDB, 'unprefixed');
    expect(backing.has('unprefixed')).toBe(true);
  });

  it('cleanup closes connections and deletes only this session’s databases', async () => {
    const backing = new Map<string, number>([['tapframe:sess_B_0123456789ab:other', 1]]);
    const { realm, opened } = fakeIdb(backing);
    const idb = installIndexedDB(realm, 'sess_A_0123456789ab');
    await openDb(realm.indexedDB, 'one');
    await openDb(realm.indexedDB, 'two');
    backing.set('tapframe:sess_A_0123456789ab:from-a-previous-load', 1);
    await idb.cleanup();
    expect(opened.every((db) => db.closed)).toBe(true);
    expect([...backing.keys()]).toEqual(['tapframe:sess_B_0123456789ab:other']);
  });

  it('cleanup works without indexedDB.databases() (older Firefox)', async () => {
    const backing = new Map<string, number>();
    const { realm } = fakeIdb(backing, false);
    const idb = installIndexedDB(realm, 'sess_A_0123456789ab');
    await openDb(realm.indexedDB, 'one');
    await idb.cleanup();
    expect(backing.size).toBe(0);
  });

  it('does nothing when the browser has no IndexedDB', async () => {
    await expect(installIndexedDB({} as Window, 's').cleanup()).resolves.toBeUndefined();
  });
});

describe('idb-names', () => {
  it('maps database names to sessions', () => {
    expect(dbPrefix('sess_A_0123456789ab')).toBe('tapframe:sess_A_0123456789ab:');
    expect(dbSession('tapframe:sess_A_0123456789ab:app:db')).toBe('sess_A_0123456789ab');
    expect(dbSession('tapframe::x')).toBeUndefined();
    expect(dbSession('firebase-local')).toBeUndefined();
  });

  it('marks databases stale only when their session has no open page and is not being written', () => {
    const names = ['tapframe:live:a', 'tapframe:gone:a', 'tapframe:writing:a', 'not-ours'];
    const map = { c1: 'live', c2: 'gone' };
    expect(staleDatabases(names, map, ['c1'], new Set(['writing']))).toEqual(['tapframe:gone:a']);
    expect(staleDatabases(names, map, ['c1', 'c2'], new Set())).toEqual(['tapframe:writing:a']);
  });
});

// ---------- routes ----------

describe('appPath / isExcluded', () => {
  it.each([
    ['/app/', '', '', '/'],
    ['/app', '', '', '/'],
    ['/app/details', '?__s=abc&x=1', '#top', '/details?x=1#top'],
    ['/app/a/b', '?__s=abc', '', '/a/b'],
    ['/apples', '', '', '/apples'],
  ])('%s%s%s → %s', (pathname, search, hash, out) =>
    expect(appPath({ pathname, search, hash })).toBe(out),
  );

  it.each([
    ['/settings/delete-account', true],
    ['/settings/delete-account/confirm', true],
    ['/settings/delete-account?x=1', true],
    ['/settings/delete-accounts', false],
    ['/settings', false],
    ['/', false],
  ])('%s excluded: %s', (path, out) =>
    expect(isExcluded(path, ['/settings/delete-account', ''])).toBe(out),
  );
});

describe('installRoutes', () => {
  function setup(exclude: string[] = []) {
    const win = winOf(dom());
    const send = vi.fn();
    const handlers = new Map<string, (p: unknown) => void>();
    installRoutes(win, exclude, send, (t, fn) => handlers.set(t, fn));
    return { win, send, handlers };
  }

  it('sends app.route without /app and __s, once per change', () => {
    const { win, send } = setup();
    win.history.pushState(null, '', '/app/details?id=7');
    win.history.replaceState({ x: 1 }, '', '/app/details?id=7');
    win.history.pushState(null, '', '/app/');
    expect(send.mock.calls).toEqual([
      ['app.route', { path: '/details?id=7' }],
      ['app.route', { path: '/' }],
    ]);
  });

  it('an excluded route goes back and shows the toast, without an app.route', () => {
    const { win, send } = setup(['/settings/delete-account']);
    const back = vi.spyOn(win.history, 'back').mockImplementation(() => undefined);
    win.history.pushState(null, '', '/app/settings/delete-account');
    expect(back).toHaveBeenCalledTimes(1);
    expect(send.mock.calls).toEqual([['toast.show', { text: EXCLUDED_TOAST }]]);
  });

  it('one navigation hitting an excluded path twice goes back twice but toasts once', () => {
    // Flutter's Navigator 1 history: replaceState with the new route, then pushState again.
    const { win, send } = setup(['/settings/delete-account']);
    const back = vi.spyOn(win.history, 'back').mockImplementation(() => undefined);
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    win.history.replaceState(null, '', '/app/settings/delete-account');
    win.history.pushState(null, '', '/app/settings/delete-account');
    expect(back).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    // A later visit to the same route toasts again.
    now.mockReturnValue(10_000 + EXCLUDED_TOAST_REPEAT_MS);
    win.history.pushState(null, '', '/app/settings/delete-account');
    expect(send.mock.calls).toEqual([
      ['toast.show', { text: EXCLUDED_TOAST }],
      ['toast.show', { text: EXCLUDED_TOAST }],
    ]);
    now.mockRestore();
  });

  it('system.navigate pushes the path and fires popstate; unsafe paths are ignored', () => {
    const { win, send, handlers } = setup();
    const pop = vi.fn();
    win.addEventListener('popstate', pop);
    handlers.get('system.navigate')!({ path: '/details' });
    expect(win.location.pathname).toBe('/app/details');
    expect(pop).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('app.route', { path: '/details' });
    for (const path of ['//evil.test/x', 'https://evil.test', '/a\\b', 7, undefined])
      handlers.get('system.navigate')!({ path });
    expect(win.location.href).toBe('http://localhost:4281/app/details');
  });

  it('system.back calls history.back', () => {
    const { win, handlers } = setup();
    const back = vi.spyOn(win.history, 'back').mockImplementation(() => undefined);
    handlers.get('system.back')!({});
    expect(back).toHaveBeenCalled();
  });
});

// ---------- look ----------

describe('look fonts and phone feel', () => {
  it('aliases exactly the 7 family names, never system-ui or sans-serif', () => {
    const css = fontFaceCss('android');
    const families = [...css.matchAll(/font-family:"([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(families)).toEqual(new Set(FONT_ALIASES));
    expect(FONT_ALIASES).toHaveLength(7);
    expect(css).not.toMatch(/system-ui|sans-serif/);
  });

  it('uses Roboto for the Android look and Inter for the iOS look, from /__tapframe/fonts/', () => {
    expect(fontFaceCss('android')).toContain('url(/__tapframe/fonts/roboto-latin.woff2)');
    expect(fontFaceCss('android')).not.toContain('inter');
    expect(fontFaceCss('ios')).toContain('url(/__tapframe/fonts/inter-latin-ext.woff2)');
    expect(fontFaceCss('ios')).not.toContain('roboto-');
  });

  it('phone-feel CSS', () => {
    expect(PHONE_CSS).toContain('overscroll-behavior:none');
    expect(PHONE_CSS).toContain('-webkit-tap-highlight-color:transparent');
    expect(PHONE_CSS).toMatch(/input,textarea\{[^}]*user-select:text/);
    // No desktop scrollbars inside the phone, in every engine.
    expect(PHONE_CSS).toContain('html,*{scrollbar-width:none}');
    expect(PHONE_CSS).toContain('::-webkit-scrollbar{display:none}');
  });
});

// ---------- touch ----------

describe('touch emulation', () => {
  const fine = (win: Window, matches: boolean) =>
    Object.defineProperty(win, 'matchMedia', { value: () => ({ matches }) });

  function list(win: Window) {
    const el = win.document.createElement('div');
    el.style.overflowY = 'auto';
    const inner = win.document.createElement('button');
    el.append(inner);
    win.document.body.append(el);
    let top = 0;
    Object.defineProperties(el, {
      scrollHeight: { value: 1000 },
      clientHeight: { value: 100 },
      scrollTop: { get: () => top, set: (v: number) => (top = Math.max(0, v)) },
    });
    return { el, inner };
  }
  const mouse = (
    win: Window & typeof globalThis,
    target: Element,
    type: string,
    x: number,
    y: number,
  ) =>
    target.dispatchEvent(
      new win.MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 0,
      }),
    );

  it('does nothing on coarse pointers', () => {
    const win = winOf(dom());
    fine(win, false);
    installTouch(win, 'drag-scroll');
    expect(win.document.documentElement.querySelector('[aria-hidden]')).toBeNull();
  });

  it('draws the finger dot and hides the cursor on fine pointers', async () => {
    const win = winOf(dom());
    fine(win, true);
    installTouch(win, 'drag-scroll');
    if (win.document.readyState === 'loading')
      await new Promise((r) => win.document.addEventListener('DOMContentLoaded', r));
    const dot = win.document.documentElement.querySelector<HTMLElement>(':scope > [aria-hidden]')!;
    expect(dot.style.width).toBe('28px');
    mouse(win, win.document.body, 'mousemove', 10, 20);
    expect([dot.style.display, dot.style.left, dot.style.top]).toEqual(['block', '10px', '20px']);
    mouse(win, win.document.body, 'mousedown', 10, 20);
    expect(dot.style.width).toBe('22px');
    mouse(win, win.document.body, 'mouseup', 10, 20);
    expect(dot.style.width).toBe('28px');
    expect(win.document.head.textContent).toContain('cursor:none');
  });

  it('finds the nearest scrollable ancestor', () => {
    const win = winOf(dom());
    const { el, inner } = list(win);
    expect(scrollableAncestor(inner, win)).toBe(el);
    expect(scrollableAncestor(win.document.body, win)).toBeNull();
  });

  it('drags to scroll after 6 px and cancels the click that ends the drag', () => {
    const win = winOf(dom());
    fine(win, true);
    installTouch(win, 'drag-scroll');
    const { el, inner } = list(win);
    const clicked = vi.fn();
    inner.addEventListener('click', clicked);

    mouse(win, inner, 'mousedown', 50, 300);
    mouse(win, inner, 'mousemove', 50, 300 - DRAG_THRESHOLD); // not past the threshold
    expect(el.scrollTop).toBe(0);
    mouse(win, inner, 'mousemove', 50, 220);
    expect(el.scrollTop).toBe(80);
    mouse(win, inner, 'mouseup', 50, 220);
    mouse(win, inner, 'click', 50, 220);
    expect(clicked).not.toHaveBeenCalled();

    // A tap without movement still clicks.
    mouse(win, inner, 'mousedown', 50, 220);
    mouse(win, inner, 'mouseup', 50, 220);
    mouse(win, inner, 'click', 50, 220);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  describe('Flutter pointer conversion', () => {
    const pointer = (
      win: Window & typeof globalThis,
      target: EventTarget,
      type: string,
      init: PointerEventInit,
    ) =>
      target.dispatchEvent(
        new win.PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerType: 'mouse',
          pointerId: 7,
          isPrimary: true,
          ...init,
        }),
      );

    function setup() {
      const win = winOf(dom());
      fine(win, true);
      installTouch(win, 'pointer-touch');
      // Flutter draws inside a shadow root; its listeners see the event at the window.
      const host = win.document.createElement('flt-glass-pane');
      win.document.body.append(host);
      const inner = host
        .attachShadow({ mode: 'open' })
        .appendChild(win.document.createElement('canvas'));
      const seen: {
        type: string;
        pointerType: string;
        pointerId: number;
        isPrimary: boolean;
        target: EventTarget | null;
        x: number;
        y: number;
        buttons: number;
      }[] = [];
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
        win.addEventListener(type, (e) => {
          const p = e as PointerEvent;
          seen.push({
            type,
            pointerType: p.pointerType,
            pointerId: p.pointerId,
            isPrimary: p.isPrimary,
            target: p.composedPath()[0] ?? null,
            x: p.clientX,
            y: p.clientY,
            buttons: p.buttons,
          });
        });
      return { win, inner, seen };
    }

    it('re-dispatches a primary-button press as touch, on composedPath()[0], same coordinates', () => {
      const { win, inner, seen } = setup();
      pointer(win, inner, 'pointerdown', { button: 0, buttons: 1, clientX: 50, clientY: 300 });
      pointer(win, inner, 'pointermove', { button: -1, buttons: 1, clientX: 50, clientY: 200 });
      pointer(win, inner, 'pointerup', { button: 0, buttons: 0, clientX: 50, clientY: 200 });
      expect(seen.map((e) => [e.type, e.x, e.y, e.buttons])).toEqual([
        ['pointerdown', 50, 300, 1],
        ['pointermove', 50, 200, 1],
        ['pointerup', 50, 200, 0],
      ]);
      for (const e of seen)
        expect(e).toMatchObject({
          pointerType: 'touch',
          pointerId: 1,
          isPrimary: true,
          target: inner,
        });
    });

    it('drops hover moves and other buttons: a finger has neither', () => {
      const { win, inner, seen } = setup();
      pointer(win, inner, 'pointermove', { button: -1, buttons: 0, clientX: 1, clientY: 1 });
      pointer(win, inner, 'pointerdown', { button: 2, buttons: 2 });
      pointer(win, inner, 'pointerup', { button: 2, buttons: 0 });
      expect(seen).toEqual([]);
    });

    it('leaves touch and pen pointers alone', () => {
      const { win, inner, seen } = setup();
      pointer(win, inner, 'pointerdown', { pointerType: 'pen', button: 0, buttons: 1 });
      expect(seen.map((e) => e.pointerType)).toEqual(['pen']);
    });

    it('lifts the finger when the button was released out of sight', () => {
      const { win, inner, seen } = setup();
      pointer(win, inner, 'pointerdown', { button: 0, buttons: 1, clientX: 5, clientY: 5 });
      // Back over the frame with no button pressed: the release happened outside.
      pointer(win, inner, 'pointermove', { button: -1, buttons: 0, clientX: 9, clientY: 9 });
      pointer(win, inner, 'pointermove', { button: -1, buttons: 0, clientX: 9, clientY: 9 });
      expect(seen.map((e) => [e.type, e.buttons])).toEqual([
        ['pointerdown', 1],
        ['pointerup', 0],
      ]);
      // A second down while one is still active cancels the first.
      pointer(win, inner, 'pointerdown', { button: 0, buttons: 1 });
      pointer(win, inner, 'pointerdown', { button: 0, buttons: 1 });
      expect(seen.slice(2).map((e) => e.type)).toEqual([
        'pointerdown',
        'pointercancel',
        'pointerdown',
      ]);
    });

    it('no drag-to-scroll for Flutter', () => {
      const win = winOf(dom());
      fine(win, true);
      installTouch(win, 'pointer-touch');
      const { el, inner } = list(win);
      mouse(win, inner, 'mousedown', 50, 300);
      mouse(win, inner, 'mousemove', 50, 200);
      expect(el.scrollTop).toBe(0);
    });
  });
});

// ---------- installClient ----------

describe('installClient', () => {
  const manifest = {
    id: 'com.x',
    framework: 'expo',
    platformLook: 'ios',
    exclude: ['/blocked'],
  } as unknown as ClientBoot['manifest'];
  const boot: ClientBoot = {
    sessionId: 'sess_A_0123456789ab',
    manifest,
    storage: { localStorage: { counter: '3' } },
    playerOrigin: PLAYER,
  };

  function setup(b: ClientBoot | null = boot) {
    const d = dom();
    const win = winOf(d);
    const player = { postMessage: vi.fn() };
    Object.defineProperty(win, 'parent', { value: player }); // framed: the parent is the player
    const api = installClient(win, b ?? undefined);
    const sent = () =>
      player.postMessage.mock.calls.map(([m, origin]) => {
        const { type, payload } = m as { type: string; payload: unknown };
        return { type, payload, origin };
      });
    return { win, api, player, sent };
  }

  it('exposes a frozen, read-only window.__tapframe', () => {
    const { win, api } = setup();
    expect((win as unknown as { __tapframe: unknown }).__tapframe).toBe(api);
    expect(api.isDemo).toBe(true);
    expect(api.manifest).toBe(manifest);
    expect(Object.isFrozen(api)).toBe(true);
    expect(() => Object.defineProperty(win, '__tapframe', { value: 1 })).toThrow();
  });

  it('never talks to window.opener: a top-level page sends nothing (SEC-R11)', () => {
    const win = winOf(dom());
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(win, 'opener', { value: opener });
    void installClient(win, boot).send('toast.show', { text: 'x' });
    expect(opener.postMessage).not.toHaveBeenCalled();
  });

  it('seeds the isolated localStorage from the boot data', () => {
    const { win } = setup();
    expect(win.localStorage.getItem('counter')).toBe('3');
  });

  it('navigator.vibrate sends haptics.impact (medium) to the player origin and returns true', () => {
    const { win, sent } = setup();
    expect(win.navigator.vibrate(200)).toBe(true);
    expect(sent()).toContainEqual({
      type: 'haptics.impact',
      payload: { style: 'medium' },
      origin: PLAYER,
    });
  });

  it('sends app.started once on load, with the path and app boot time', async () => {
    const { sent } = setup();
    await vi.waitFor(() => expect(sent().filter((m) => m.type === 'app.started')).toHaveLength(1));
    const started = sent().find((m) => m.type === 'app.started')!;
    expect(started.payload).toEqual({ path: '/', appBootMs: expect.any(Number) });
  });

  it('reports errors as analytics.event app.error, short and capped', () => {
    const { win, sent } = setup();
    for (let i = 0; i < 25; i++)
      win.dispatchEvent(new win.ErrorEvent('error', { message: 'x'.repeat(500) }));
    const errors = sent().filter((m) => m.type === 'analytics.event');
    expect(errors).toHaveLength(20);
    expect(errors[0]!.payload).toEqual({ name: 'app.error', props: { message: 'x'.repeat(200) } });
  });

  it('applies the excluded routes from the manifest', () => {
    const { win, sent } = setup();
    vi.spyOn(win.history, 'back').mockImplementation(() => undefined);
    win.history.pushState(null, '', '/app/blocked/x');
    expect(sent()).toContainEqual({
      type: 'toast.show',
      payload: { text: EXCLUDED_TOAST },
      origin: PLAYER,
    });
  });

  it('injects phone-feel CSS and the look fonts for the platform look', () => {
    const { win } = setup();
    const css = win.document.head.textContent!;
    expect(css).toContain('overscroll-behavior:none');
    expect(css).toContain('inter-latin.woff2');
  });

  it('without boot data it still isolates storage but sends nothing', () => {
    const { win, api, player } = setup(null);
    expect(api.manifest).toBeNull();
    win.localStorage.setItem('a', '1');
    win.navigator.vibrate(1);
    expect(player.postMessage).not.toHaveBeenCalled();
  });
});
