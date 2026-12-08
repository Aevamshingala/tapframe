'use client';
// <Tapframe> (spec › React wrapper › @tapframe/react): a thin wrapper around <tap-frame> with no
// behaviour of its own. Props become the element's kebab-case attributes (strings, only the ones
// that are set), the element's events become callbacks, and the ref is the element itself.
import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from 'react';
import type { TapframeElement } from '@tapframe/player';
import type { TapframeElementAttributes } from './jsx.js';

export type TapframeProps = {
  /** URL of the `.tapframe` file, relative to the page. */
  src: string;
  device?: string;
  color?: string;
  autoplay?: 'visible' | 'click' | 'off';
  controls?: string;
  poster?: string;
  scale?: 'fit' | number;
  theme?: 'light' | 'dark' | 'auto';
  nav?: 'gesture' | 'three-button';
  /** Forces the platform look; by default it follows `device` (or the file's look). */
  look?: 'android' | 'ios';
  startPath?: string;
  /** Where the runtime is served from; in Phase 1 your local runtime (`tapframe serve-runtime`). */
  runtimeOrigin?: string;
  apiOrigin?: string;
  className?: string;
  style?: CSSProperties;
  onReady?: () => void;
  onStart?: () => void;
  onScreen?: (path: string) => void;
  onEnd?: (reason: 'timeout' | 'user', seconds: number) => void;
  onError?: (code: string, message: string) => void;
};

/** Prop → attribute (spec › Player › Attributes). */
export const ATTRIBUTES = {
  src: 'src',
  device: 'device',
  color: 'color',
  autoplay: 'autoplay',
  controls: 'controls',
  poster: 'poster',
  scale: 'scale',
  theme: 'theme',
  nav: 'nav',
  look: 'look',
  startPath: 'start-path',
  runtimeOrigin: 'runtime-origin',
  apiOrigin: 'api-origin',
} as const satisfies Partial<Record<keyof TapframeProps, keyof TapframeElementAttributes>>;

type AttributeProp = keyof typeof ATTRIBUTES;

/** Event `detail`s as the player dispatches them (spec › Player › JavaScript API). */
type ScreenDetail = { path: string };
type EndDetail = { reason: 'timeout' | 'user'; seconds: number };
type ErrorDetail = { code: string; message: string };

/** The attributes for the props that are set, as strings. */
export function toAttributes(props: Partial<Pick<TapframeProps, AttributeProp>>) {
  const attributes: Partial<Record<(typeof ATTRIBUTES)[AttributeProp], string>> = {};
  for (const prop of Object.keys(ATTRIBUTES) as AttributeProp[]) {
    const value = props[prop];
    if (value !== undefined && value !== null) attributes[ATTRIBUTES[prop]] = String(value);
  }
  return attributes;
}

const detail = <T,>(event: Event) => (event as CustomEvent<T>).detail;

/**
 * Renders `<tap-frame>`. The player is imported in an effect, so server rendering never touches
 * `customElements`; until it loads, the element is an unupgraded `<tap-frame>` (its methods exist
 * once `customElements.whenDefined('tap-frame')` resolves).
 */
export const Tapframe = forwardRef<TapframeElement, TapframeProps>(function Tapframe(props, ref) {
  const { className, style, onReady, onStart, onScreen, onEnd, onError } = props;
  const element = useRef<TapframeElement>(null);
  useImperativeHandle(ref, () => element.current!, []);

  useEffect(() => {
    import('@tapframe/player').catch((err: unknown) =>
      console.error('[tapframe] Could not load @tapframe/player.', err),
    );
  }, []);

  useEffect(() => {
    const el = element.current;
    if (!el) return;
    const listeners: [string, (event: Event) => void][] = [];
    const on = (type: string, listener: (event: Event) => void) => {
      el.addEventListener(type, listener);
      listeners.push([type, listener]);
    };
    if (onReady) on('ready', () => onReady());
    if (onStart) on('start', () => onStart());
    if (onScreen) on('screen', (e) => onScreen(detail<ScreenDetail>(e).path));
    if (onEnd)
      on('end', (e) => {
        const { reason, seconds } = detail<EndDetail>(e);
        onEnd(reason, seconds);
      });
    if (onError)
      on('error', (e) => {
        const { code, message } = detail<ErrorDetail>(e);
        onError(code, message);
      });
    return () => {
      for (const [type, listener] of listeners) el.removeEventListener(type, listener);
    };
  }, [onReady, onStart, onScreen, onEnd, onError]);

  // `class`, not `className`: React 18 renders className on a custom element as a literal
  // `classname` attribute; `class` works the same in 18 and 19.
  return <tap-frame ref={element} class={className} style={style} {...toAttributes(props)} />;
});
Tapframe.displayName = 'Tapframe';
