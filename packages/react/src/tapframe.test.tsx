import { act, createRef, type ComponentProps } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { TapframeElement } from '@tapframe/player';
import { ATTRIBUTES, Tapframe, toAttributes } from './tapframe.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root | undefined;
// Every test also fails on any console error or warning (React reports prop and hydration problems there).
let errors: MockInstance<typeof console.error>;
let warnings: MockInstance<typeof console.warn>;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  errors = vi.spyOn(console, 'error');
  warnings = vi.spyOn(console, 'warn');
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  expect(errors).not.toHaveBeenCalled();
  expect(warnings).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

function render(props: ComponentProps<typeof Tapframe>) {
  act(() => {
    root ??= createRoot(container);
    root.render(<Tapframe {...props} />);
  });
  return container.querySelector('tap-frame') as TapframeElement;
}

const attributesOf = (el: Element) =>
  Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));

/** Resolves once the dynamic import() in the component's effect has defined <tap-frame>. */
const defined = () =>
  act(async () => {
    await customElements.whenDefined('tap-frame');
  });

// Must run first: nothing defines <tap-frame> until a <Tapframe> has mounted on the client.
describe('loading the player', () => {
  it('imports @tapframe/player only after mounting', async () => {
    expect(customElements.get('tap-frame')).toBeUndefined();
    const el = render({ src: '/demo.tapframe' });
    await defined();
    const { TapframeElement } = await import('@tapframe/player');
    expect(customElements.get('tap-frame')).toBe(TapframeElement);
    expect(el).toBeInstanceOf(TapframeElement);
  });
});

describe('attributes', () => {
  it('maps every prop to its kebab-case attribute, as strings', () => {
    const el = render({
      src: '/demo.tapframe',
      device: 'iphone-15',
      color: 'silver',
      autoplay: 'visible',
      controls: 'restart,back,rotate',
      poster: '/poster.png',
      scale: 0.75,
      theme: 'dark',
      nav: 'three-button',
      look: 'ios',
      startPath: '/details',
      runtimeOrigin: 'http://localhost:4281',
      apiOrigin: 'https://api.example.test',
      className: 'demo',
      style: { maxWidth: 320 },
    });
    expect(attributesOf(el)).toEqual({
      src: '/demo.tapframe',
      device: 'iphone-15',
      color: 'silver',
      autoplay: 'visible',
      controls: 'restart,back,rotate',
      poster: '/poster.png',
      scale: '0.75',
      theme: 'dark',
      nav: 'three-button',
      look: 'ios',
      'start-path': '/details',
      'runtime-origin': 'http://localhost:4281',
      'api-origin': 'https://api.example.test',
      class: 'demo',
      style: 'max-width: 320px;',
    });
  });

  it('omits props that are not set', () => {
    const el = render({ src: '/demo.tapframe' });
    expect(attributesOf(el)).toEqual({ src: '/demo.tapframe' });
    expect(toAttributes({ src: 'a', device: undefined, scale: 'fit' })).toEqual({
      src: 'a',
      scale: 'fit',
    });
  });

  it('updates and removes attributes on re-render', () => {
    render({ src: '/a.tapframe', device: 'pixel-8' });
    const el = render({ src: '/b.tapframe' });
    expect(attributesOf(el)).toEqual({ src: '/b.tapframe' });
  });

  it('sets values as text: markup in a value is never parsed', () => {
    const el = render({ src: '"><img src=x onerror=alert(1)>', className: '<b>x</b>' });
    expect(el.getAttribute('src')).toBe('"><img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
    expect(container.children).toHaveLength(1);
  });

  it('never names an element property (React 19 would assign a property, not an attribute)', async () => {
    const el = render({ src: '/demo.tapframe' });
    await defined();
    for (const name of Object.values(ATTRIBUTES)) expect(name in el, name).toBe(false);
  });
});

describe('events', () => {
  const dispatch = (el: Element, type: string, detail: unknown) =>
    el.dispatchEvent(new CustomEvent(type, { detail }));

  it('calls the callbacks with the event details', () => {
    const calls = {
      onReady: vi.fn(),
      onStart: vi.fn(),
      onScreen: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const el = render({ src: '/demo.tapframe', ...calls });
    dispatch(el, 'ready', {});
    dispatch(el, 'start', {});
    dispatch(el, 'screen', { path: '/details' });
    dispatch(el, 'end', { reason: 'timeout', seconds: 42 });
    dispatch(el, 'error', { code: 'fetch-failed', message: 'HTTP 404' });
    expect(calls.onReady).toHaveBeenCalledExactlyOnceWith();
    expect(calls.onStart).toHaveBeenCalledExactlyOnceWith();
    expect(calls.onScreen).toHaveBeenCalledExactlyOnceWith('/details');
    expect(calls.onEnd).toHaveBeenCalledExactlyOnceWith('timeout', 42);
    expect(calls.onError).toHaveBeenCalledExactlyOnceWith('fetch-failed', 'HTTP 404');
  });

  it('uses the latest callbacks after a re-render, and drops removed ones', () => {
    const first = vi.fn();
    const second = vi.fn();
    const onEnd = vi.fn();
    render({ src: '/demo.tapframe', onScreen: first, onEnd });
    const el = render({ src: '/demo.tapframe', onScreen: second });
    dispatch(el, 'screen', { path: '/' });
    dispatch(el, 'end', { reason: 'user', seconds: 1 });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledExactlyOnceWith('/');
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('removes every listener on unmount', () => {
    const calls = {
      onReady: vi.fn(),
      onStart: vi.fn(),
      onScreen: vi.fn(),
      onEnd: vi.fn(),
      onError: vi.fn(),
    };
    const el = render({ src: '/demo.tapframe', ...calls });
    const added = vi.spyOn(el, 'addEventListener');
    const removed = vi.spyOn(el, 'removeEventListener');
    act(() => root!.unmount());
    root = undefined;
    expect(el.isConnected).toBe(false);
    expect(added).not.toHaveBeenCalled();
    expect(removed.mock.calls.map(([type]) => type).sort()).toEqual(
      ['end', 'error', 'ready', 'screen', 'start'].sort(),
    );
    dispatch(el, 'ready', {});
    dispatch(el, 'start', {});
    dispatch(el, 'screen', { path: '/' });
    dispatch(el, 'end', { reason: 'user', seconds: 1 });
    dispatch(el, 'error', { code: 'integrity', message: '' });
    for (const fn of Object.values(calls)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('ref', () => {
  it('is the <tap-frame> element, with the player API once defined', async () => {
    const ref = createRef<TapframeElement>();
    act(() => {
      root = createRoot(container);
      root.render(<Tapframe ref={ref} src="/demo.tapframe" autoplay="off" />);
    });
    await defined();
    const el = container.querySelector('tap-frame');
    expect(ref.current).toBe(el);
    expect(ref.current!.state).toBe('idle');
    for (const method of ['start', 'restart', 'stop', 'navigate', 'setDevice'] as const)
      expect(typeof ref.current![method]).toBe('function');
    const onEnd = vi.fn();
    ref.current!.addEventListener('end', onEnd);
    ref.current!.stop(); // idle: back to the poster, no `end`
    expect(ref.current!.state).toBe('idle');
    expect(onEnd).not.toHaveBeenCalled();
    act(() => root!.unmount());
    root = undefined;
    expect(ref.current).toBeNull();
  });
});

describe('hydration', () => {
  const props = {
    src: '/demo.tapframe',
    device: 'pixel-8',
    scale: 'fit',
    startPath: '/details',
    runtimeOrigin: 'http://localhost:4281',
    className: 'demo',
    style: { maxWidth: 320, margin: '0 auto' },
    onReady: () => undefined,
  } as const;

  async function hydrate() {
    const html = renderToString(<Tapframe {...props} />);
    container.innerHTML = html;
    const server = container.querySelector('tap-frame');
    const recoverable = vi.fn();
    await act(async () => {
      root = hydrateRoot(container, <Tapframe {...props} />, { onRecoverableError: recoverable });
    });
    // Console errors and warnings are checked after each test.
    expect(recoverable).not.toHaveBeenCalled();
    // Hydrated in place, not re-created.
    expect(container.querySelector('tap-frame')).toBe(server);
    return { html, server: server! };
  }

  it('hydrates the server markup without warnings', async () => {
    const { html, server } = await hydrate();
    expect(html).toContain('<tap-frame class="demo" style="max-width:320px;margin:0 auto"');
    expect(server.getAttribute('class')).toBe('demo');
  });

  it('hydrates without warnings when the player was already defined (upgraded before hydration)', async () => {
    await import('@tapframe/player');
    const { server } = await hydrate();
    expect(server.shadowRoot).not.toBeNull();
  });
});
