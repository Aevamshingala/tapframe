# @tapframe/react

React wrapper for the [`<tap-frame>` player](https://www.npmjs.com/package/@tapframe/player). A
client component (`'use client'`) that loads the player with a dynamic `import()` inside an effect, so
server rendering (Next.js App Router included) never touches `customElements`. It adds no behaviour of
its own.

## Install

```sh
npm install @tapframe/react@beta
```

Peer dependency: `react >= 18`. `@tapframe/player` is installed with it.

## Usage

```tsx
import { Tapframe } from '@tapframe/react';

export default function Demo() {
  return (
    <Tapframe
      src="/demos/my-app.tapframe"
      runtimeOrigin="http://localhost:4281"
      device="pixel-8"
      autoplay="click"
      onScreen={(path) => console.log('screen', path)}
      onEnd={(reason, seconds) => console.log('ended', reason, seconds)}
      onError={(code, message) => console.error(code, message)}
    />
  );
}
```

Props mirror the player's attributes in camelCase (`src`, `device`, `color`, `autoplay`, `controls`,
`poster`, `scale`, `theme`, `nav`, `startPath`, `runtimeOrigin`, `apiOrigin`), plus `className`,
`style` and the callbacks `onReady`, `onStart`, `onScreen(path)`, `onEnd(reason, seconds)`,
`onError(code, message)`. Only set props become attributes.

The forwarded `ref` is the `<tap-frame>` element (`TapframeElement`); its methods (`start()`,
`restart()`, `navigate(path)`, …) exist once `customElements.whenDefined('tap-frame')` resolves. A JSX
type for `<tap-frame>` is included.

In Phase 1, run `tapframe serve-runtime` and point `runtimeOrigin` at it (never your page's own origin).

Full reference: spec › **React wrapper and WordPress plugin › @tapframe/react**. ESM + CJS.

MIT licence.
