// JSX typing for <tap-frame> (spec › @tapframe/react: "Ships a JSX type declaration for tap-frame
// in IntrinsicElements"). Augments `React.JSX`, the namespace both the automatic runtime
// (`react/jsx-runtime`) and the classic one use with @types/react 18.3 and 19; in 18.3 the global
// `JSX` namespace extends it, so `<tap-frame>` type-checks there too.
import type { DetailedHTMLProps, HTMLAttributes } from 'react';
import type { TapframeElement } from '@tapframe/player';

/** The element's attributes (spec › Player › Attributes). Values are strings, as in HTML. */
export type TapframeElementAttributes = DetailedHTMLProps<
  HTMLAttributes<TapframeElement>,
  TapframeElement
> & {
  /** Use `class` on the element: React 18 renders `className` on custom elements as `classname`. */
  class?: string;
  src?: string;
  device?: string;
  color?: string;
  autoplay?: string;
  controls?: string;
  poster?: string;
  scale?: string;
  theme?: string;
  nav?: string;
  look?: string;
  'start-path'?: string;
  'runtime-origin'?: string;
  'api-origin'?: string;
};

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'tap-frame': TapframeElementAttributes;
    }
  }
}
