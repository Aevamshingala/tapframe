---
title: React and Next.js
description: Embed a Tapframe demo in a React or Next.js app with @tapframe/react. Install, props, callbacks, the ref API, server rendering, and complete examples for the App Router, Pages Router and Vite.
order: 12
---

# React and Next.js

## Summary

`@tapframe/react` is a thin client component around the [`<tap-frame>` player](embedding-the-player.md).
It adds no behaviour of its own:

- **Props** become the element's attributes (camelCase → kebab-case, values as strings, only the
  ones you set).
- **Callbacks** (`onReady`, `onStart`, `onScreen`, `onEnd`, `onError`) are attached as event
  listeners and removed on unmount.
- **The ref** is the `<tap-frame>` element itself, so you can call `start()`, `restart()`,
  `navigate()` and so on.
- **Server rendering is safe.** The player is imported inside `useEffect`, so `customElements` is
  never touched on the server, and there are no hydration warnings.

It works with React 18 and 19, and the package is under 1 KB gzipped (the player, about 40 KB
gzipped, loads after the component mounts).

```tsx
import { Tapframe } from '@tapframe/react';

<Tapframe src="/demos/my-app.tapframe" runtimeOrigin="https://run.yoursite.com" />;
```

## Install

```sh
npm install @tapframe/react@beta
```

`@tapframe/player` is installed with it. The peer dependency is `react >= 18`.

You also need:

1. A built `.tapframe` file in your public folder (see the [quick start](../quick-start.md)).
2. A runtime origin: `tapframe serve-runtime` while developing (`http://localhost:4281`) and your
   own runtime domain in production (see [Deploying to production](deployment.md)).

## Props

| Prop            | Type                            | Attribute        | Notes                                                     |
| --------------- | ------------------------------- | ---------------- | --------------------------------------------------------- |
| `src`           | `string`                        | `src`            | **Required.** URL of the `.tapframe` file                 |
| `runtimeOrigin` | `string`                        | `runtime-origin` | **Set it.** Must be a different origin from your site     |
| `device`        | `string`                        | `device`         | `pixel-8`, `galaxy-s24`, `iphone-16`, `iphone-se`, `none` |
| `color`         | `string`                        | `color`          | `black`, `silver`, `blue`                                 |
| `autoplay`      | `'visible' \| 'click' \| 'off'` | `autoplay`       | Default `click`                                           |
| `controls`      | `string`                        | `controls`       | e.g. `"restart,back,rotate,device,fullscreen"`            |
| `poster`        | `string`                        | `poster`         | Image URL shown before start                              |
| `scale`         | `'fit' \| number`               | `scale`          | `fit` or 0.1–4                                            |
| `theme`         | `'light' \| 'dark' \| 'auto'`   | `theme`          | Colours of the controls and cards                         |
| `nav`           | `'gesture' \| 'three-button'`   | `nav`            | Android look only                                         |
| `look`          | `'android' \| 'ios'`            | `look`           | Forces a look; by default it follows `device`             |
| `startPath`     | `string`                        | `start-path`     | Route to open, e.g. `/details`                            |
| `apiOrigin`     | `string`                        | `api-origin`     | For hosted demo ids; not used yet                         |
| `className`     | `string`                        | `class`          | Rendered as `class` (works the same in React 18 and 19)   |
| `style`         | `CSSProperties`                 | `style`          | Use it for CSS custom properties too (below)              |

What every attribute does is described in
[Embedding the player › Attributes](embedding-the-player.md#attributes). Invalid values fall back to
the player's defaults instead of throwing.

## Callbacks

| Callback   | Signature                                                | Fires when                                                                           |
| ---------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `onReady`  | `() => void`                                             | The runtime has loaded the file                                                      |
| `onStart`  | `() => void`                                             | The session started                                                                  |
| `onScreen` | `(path: string) => void`                                 | The app changed route                                                                |
| `onEnd`    | `(reason: 'timeout' \| 'user', seconds: number) => void` | The session timer ran out, or the visitor stopped it                                 |
| `onError`  | `(code: string, message: string) => void`                | Any player error (see [Error codes](../reference/error-codes.md#player-error-codes)) |

Listeners are re-attached when a callback changes and removed on unmount. Wrap callbacks in
`useCallback` if you don't want them re-attached on every render. React strict mode's double effect
still leaves exactly one listener per event.

`path` comes from the demo app. Treat it as text: render it with JSX (which escapes it), never with
`dangerouslySetInnerHTML`.

## Next.js App Router

The component is already marked `'use client'`, so you can render it straight from a **server
component**:

```tsx
// app/demo/page.tsx  (a server component)
import { Tapframe } from '@tapframe/react';

export default function DemoPage() {
  return (
    <main>
      <h1>Try the app</h1>
      <Tapframe
        src="/demos/my-app.tapframe"
        runtimeOrigin={process.env.NEXT_PUBLIC_TAPFRAME_RUNTIME ?? 'http://localhost:4281'}
        device="iphone-16"
        controls="restart,back,rotate,fullscreen"
      />
    </main>
  );
}
```

Put the file at `public/demos/my-app.tapframe`, and the runtime URL in your environment:

```sh
# .env.local (development)
NEXT_PUBLIC_TAPFRAME_RUNTIME=http://localhost:4281

# production environment
NEXT_PUBLIC_TAPFRAME_RUNTIME=https://run.yoursite.com
```

Callbacks are functions, so they can't be passed from a server component. Use them from a client
component:

```tsx
// app/demo/demo-player.tsx
'use client';
import { useRef, useState } from 'react';
import { Tapframe, type TapframeElement } from '@tapframe/react';

export function DemoPlayer() {
  const player = useRef<TapframeElement>(null);
  const [screen, setScreen] = useState('/');
  const [ended, setEnded] = useState<string | null>(null);

  return (
    <section>
      <Tapframe
        ref={player}
        src="/demos/my-app.tapframe"
        runtimeOrigin={process.env.NEXT_PUBLIC_TAPFRAME_RUNTIME!}
        autoplay="visible"
        onScreen={setScreen}
        onEnd={(reason, seconds) => setEnded(`${reason} after ${seconds} s`)}
        onError={(code, message) => console.error('[demo]', code, message)}
      />
      <p>Current screen: {screen}</p>
      {ended && <p>Demo ended ({ended})</p>}
      <button onClick={() => player.current?.navigate('/settings')}>Show settings</button>
      <button onClick={() => player.current?.restart()}>Start over</button>
    </section>
  );
}
```

```tsx
// app/demo/page.tsx
import { DemoPlayer } from './demo-player';

export default function DemoPage() {
  return <DemoPlayer />;
}
```

## Next.js Pages Router

Works the same; no `dynamic(..., { ssr: false })` is needed.

```tsx
// pages/demo.tsx
import { Tapframe } from '@tapframe/react';

export default function Demo() {
  return <Tapframe src="/demos/my-app.tapframe" runtimeOrigin="http://localhost:4281" />;
}
```

## Vite / Create React App / any React app

```tsx
// src/App.tsx
import { Tapframe } from '@tapframe/react';

export default function App() {
  return (
    <Tapframe
      src="/demos/my-app.tapframe" // public/demos/my-app.tapframe
      runtimeOrigin={import.meta.env.VITE_TAPFRAME_RUNTIME}
      onReady={() => console.log('demo ready')}
    />
  );
}
```

Your dev server (for example `:5173`) and `tapframe serve-runtime` (`:4281`) are different origins,
so this works locally as is.

## Using the ref

The ref is the `<tap-frame>` element (`TapframeElement`). Its methods exist once the player has
loaded, that is after `customElements.whenDefined('tap-frame')` resolves. Calling one earlier throws.

```tsx
'use client';
import { useEffect, useRef } from 'react';
import { Tapframe, type TapframeElement } from '@tapframe/react';

export function AutoStart() {
  const ref = useRef<TapframeElement>(null);

  useEffect(() => {
    customElements.whenDefined('tap-frame').then(() => ref.current?.start());
  }, []);

  return (
    <Tapframe
      ref={ref}
      src="/demos/my-app.tapframe"
      runtimeOrigin="http://localhost:4281"
      autoplay="off"
    />
  );
}
```

| Method / property | What it does                                             |
| ----------------- | -------------------------------------------------------- |
| `start()`         | Loads and starts the demo                                |
| `restart()`       | Starts a fresh session (seed data restored)              |
| `stop()`          | Ends the demo and shows the poster again                 |
| `navigate(path)`  | Opens a route in the running app (path starts with `/`)  |
| `setDevice(key)`  | Changes the frame without reloading the app              |
| `state`           | `'idle' \| 'loading' \| 'running' \| 'ended' \| 'error'` |
| `ready`           | A promise that resolves after the first load             |

Full details: [Embedding the player › JavaScript API](embedding-the-player.md#javascript-api).

## Styling

`className` and `style` go on the element. The player's look is set with CSS custom properties and
`::part()`:

```tsx
<Tapframe
  src="/demos/my-app.tapframe"
  runtimeOrigin="http://localhost:4281"
  className="demo"
  style={{ '--tapframe-accent': '#0f766e', maxWidth: 420 } as React.CSSProperties}
/>
```

```css
.demo::part(controls) {
  gap: 12px;
}
```

The full list is in [Embedding the player › Styling hooks](embedding-the-player.md#styling-hooks).

## TypeScript

The package ships its types and a JSX type for `<tap-frame>`, so you can also render the element
directly if you prefer:

```tsx
'use client';
import { useEffect } from 'react';

export function RawPlayer() {
  useEffect(() => {
    import('@tapframe/player');
  }, []);
  return <tap-frame src="/demos/my-app.tapframe" runtime-origin="http://localhost:4281" />;
}
```

Exports: `Tapframe`, `TapframeProps`, `TapframeElement`, `TapframeElementAttributes`. ESM and
CommonJS builds are included.

## Common problems

| Symptom                                                    | Fix                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| "This demo can't start." / `same-origin-runtime`           | `runtimeOrigin` is missing or equals your site's origin. Set it to the runtime's own origin |
| `ref.current.start is not a function`                      | The player hasn't loaded yet; wait for `customElements.whenDefined('tap-frame')`            |
| Callbacks fire twice in development                        | Expected for your own effects in strict mode, not for the player's events; check your code  |
| `Functions cannot be passed directly to Client Components` | You passed a callback from a server component. Move it into a `'use client'` component      |
| `Could not load @tapframe/player.` in the console          | The dynamic import failed; check that `@tapframe/player` is installed and bundled           |

More in [Troubleshooting](troubleshooting.md).
