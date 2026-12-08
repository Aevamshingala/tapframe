---
title: Embedding the player
description: The <tap-frame> web component. Loading it, every attribute, the JavaScript API, events, styling hooks, controls, what it draws for each bridge message, error states and the React wrapper.
order: 22
---

# Embedding the player

`<tap-frame>` is a custom element with no framework and no runtime dependencies (under 40 KB
gzipped). It draws the phone, loads the `.tapframe` file, hosts the runtime iframe and acts out the
app's bridge messages as system UI.

## Summary

```html
<tap-frame src="/demos/my-app.tapframe" runtime-origin="https://run.yoursite.com"></tap-frame>
<script src="player.js"></script>
```

- `src`: your `.tapframe` file. `runtime-origin`: where the runtime runs, which must be a
  **different origin** from your page (`http://localhost:4281` with `tapframe serve-runtime`
  locally, your own subdomain in production: see [Deploying to production](deployment.md)).
- Everything else is optional: the device, controls, autoplay, theme and so on (below).
- For React and Next.js, use [`@tapframe/react`](react.md).

## Loading it

```sh
npm install @tapframe/player@beta
```

| Build | File                                            | Use                                                                                                                                         |
| ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| IIFE  | `@tapframe/player/player.js` (`dist/player.js`) | `<script src="player.js"></script>` on any page: copy the file into your site, or load it from a CDN                                        |
| ESM   | `@tapframe/player` (`dist/index.js`)            | `import '@tapframe/player'` in a bundler; importing defines the element. Also exports `TapframeElement` and the `State` / `ErrorCode` types |

From a CDN, with no build step (pin the exact version):

```html
<script src="https://cdn.jsdelivr.net/npm/@tapframe/player@0.1.0-beta.1/dist/player.js"></script>
```

Both builds bundle `@tapframe/devices` (presets and frame drawings). The element is defined once:
`if (!customElements.get('tap-frame')) customElements.define('tap-frame', TapframeElement)`, so
loading the player twice is harmless.

```html
<tap-frame
  src="demo.tapframe"
  runtime-origin="http://localhost:4281"
  device="iphone-16"
  color="silver"
  autoplay="visible"
  controls="restart,back,rotate,device,fullscreen"
></tap-frame>
<script src="player.js"></script>
```

## Attributes

| Attribute        | Values                                                                                                                                                                                | Default                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src`            | URL of the `.tapframe` file (relative to the page; `http:`, `https:` or `blob:`). Hosted ids (`tf_…`) aren't available yet                                                            | required                                                                                                                             |
| `runtime-origin` | http(s) URL of the runtime origin. **Must differ from the page's origin**. Only the origin is used (a path is ignored)                                                                | `https://run.tapframe.dev`, which isn't live: **always set it** (`http://localhost:4281` locally, your runtime domain in production) |
| `device`         | a preset key (`pixel-8`, `galaxy-s24`, `iphone-16`, `iphone-se`), or `none` for no frame. The look (status bar, sheets, font) follows the device, so **one build plays as any phone** | the manifest's device, then `pixel-8`                                                                                                |
| `color`          | `black`, `silver`, `blue`                                                                                                                                                             | `black`                                                                                                                              |
| `autoplay`       | `visible` (starts at 30% visibility), `click` (play button), `off` (only `start()`)                                                                                                   | `click`                                                                                                                              |
| `controls`       | comma list of `restart`, `back`, `rotate`, `device`, `fullscreen` (order kept, unknown names dropped; empty string = no controls)                                                     | `restart,back`                                                                                                                       |
| `poster`         | image URL shown on the poster before start                                                                                                                                            | none: a generic phone screen                                                                                                         |
| `scale`          | `fit`, or a number from 0.1 to 4                                                                                                                                                      | `fit`                                                                                                                                |
| `theme`          | `light`, `dark`, `auto` (controls and cards follow `prefers-color-scheme`)                                                                                                            | `auto`                                                                                                                               |
| `nav`            | `gesture`, `three-button` (Android look only)                                                                                                                                         | `gesture`                                                                                                                            |
| `look`           | `android` or `ios`: force a look regardless of the device (rarely needed)                                                                                                             | the device's look; with `device="none"`, the file's                                                                                  |
| `start-path`     | route to open, e.g. `/details`                                                                                                                                                        | the manifest's `startPath`                                                                                                           |
| `api-origin`     | URL for hosted ids                                                                                                                                                                    | `https://api.tapframe.dev` (not used yet)                                                                                            |

Invalid values fall back to the default instead of throwing.

Changing attributes on a live player:

| Attribute changed                         | Effect                                                                |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `src`                                     | Stops the demo, drops the downloaded file                             |
| `device`, `color`, `scale`, `nav`, `look` | Re-lays out the frame and resizes the iframe **in place** (no reload) |
| `controls`                                | Re-renders the controls row                                           |
| `poster`                                  | Updates the poster image                                              |
| `autoplay`                                | Re-arms autoplay                                                      |

`runtime-origin`, `start-path` and `theme` are read when they're used (on start, and by CSS).

## JavaScript API

```js
const player = document.querySelector('tap-frame');
await player.ready; // resolves after the first runtime.loaded
player.state; // 'idle' | 'loading' | 'running' | 'ended' | 'error'
```

| Member                 | Behaviour                                                                                                                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ready: Promise<void>` | Resolves after the first `runtime.loaded`                                                                                                                                                                         |
| `start()`              | Starts loading if not already loading or running (also from `ended` and `error`)                                                                                                                                  |
| `restart()`            | Sends `system.reset`; the next `runtime.ready` acknowledges it and the player loads a **new session** (fresh seed). No acknowledgement within 3 s → the iframe is re-created. When not running, same as `start()` |
| `stop()`               | Removes the iframe and returns to the poster (new tab: sends `runtime.close`, and the tab closes itself)                                                                                                          |
| `navigate(path)`       | Sends `system.navigate` (only while running; the path must start with `/`)                                                                                                                                        |
| `setDevice(key)`       | Changes the frame and iframe size **without reloading the app** (`key` = preset or `none`)                                                                                                                        |
| `state`                | Current state                                                                                                                                                                                                     |

### States

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> loading: start
  loading --> running: runtime.loaded
  loading --> error: fail
  running --> loading: restart
  running --> ended: session timer
  running --> error: fail
  ended --> loading: start / restart
  error --> loading: start / restart (Retry)
  idle --> idle: stop
  loading --> idle: stop
  running --> idle: stop
  ended --> idle: stop
  error --> idle: stop
```

### Events

`CustomEvent`s dispatched on the element:

| Event    | `detail`                                   | When                                             |
| -------- | ------------------------------------------ | ------------------------------------------------ |
| `ready`  | `{}`                                       | The runtime loaded the file                      |
| `start`  | `{}`                                       | The session started (right after `ready`)        |
| `screen` | `{ path }`                                 | The app changed route (`app.route`)              |
| `end`    | `{ reason: 'timeout' \| 'user', seconds }` | Session timer ran out, or `stop()` while running |
| `error`  | `{ code, message }`                        | Any error (see below)                            |

```js
player.addEventListener('screen', (e) => console.log('now on', e.detail.path));
player.addEventListener('end', (e) => console.log(e.detail.reason, e.detail.seconds));
```

## What the visitor sees

### Frame, status bar, bottom bar

- The frame is a generic SVG phone drawn from the preset's geometry (no logos or trademarks).
- Status bar height comes from the preset; background and icon colour from `manifest.statusBar`.
  The clock shows the visitor's local time as `HH:MM`, updated on the minute. Signal, wifi and
  battery icons are inline SVG.
- **Android look:** a gesture pill (the preset's bottom bar), or with `nav="three-button"` a 48 px
  3-button nav bar: back → `system.back`, home → `system.navigate` to `start-path` or the manifest's
  `startPath`, recents does nothing (`aria-disabled`). The iframe gets shorter by the difference.
- **iOS look:** a home indicator pill (`nav` is ignored).

### Scaling

The stage is a fixed box of frame width × frame height (CSS px). A `ResizeObserver` on the element
computes `scale = hostWidth / frameWidth` (or uses the `scale` number) and applies
`transform: scale(s)` from the top left; the element's height is set to `frameHeight × s`. In
fullscreen, `fit` is also limited by the height.

Default host style: `display: block; width: 100%; max-width: 380px`. Override it with normal CSS on
`tap-frame`.

### Controls

Real `<button>`s with `aria-label`s, keyboard focusable:

| Control      | Action                                                                                                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `restart`    | `restart()`                                                                                                                                                                                         |
| `back`       | `system.back` (the app's `history.back()`)                                                                                                                                                          |
| `rotate`     | Landscape: iframe width and height swap, the frame turns −90°, the status bar is hidden and the bottom bar becomes a strip on the right (the 3-button bar stacks there). `aria-pressed` reflects it |
| `device`     | Menu of presets plus "No frame"                                                                                                                                                                     |
| `fullscreen` | `requestFullscreen()` on the element; again to exit                                                                                                                                                 |

### Acting out bridge messages

Sheets, banners and dialogs are drawn **inside the screen area, over the iframe**, so they look like
system UI. Every string comes from the demo and is set **as text, never as HTML**. One sheet or
dialog at a time: a new one dismisses the open one, which replies with its cancel value; tapping
outside a sheet cancels it.

| Message             | Player behaviour                                                                                                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `haptics.*`         | Shakes the stage for 200 ms (class `shaking`). With `prefers-reduced-motion`, a small vibration icon in the status bar for 600 ms instead                                                                                                |
| `notification.show` | Banner slides down from the status bar (look-specific style), hides after 4 s, tap to dismiss. `icon` only when it's a `data:image/(png\|jpeg\|gif\|webp);base64,` URL of at most 200 KB, so the host never fetches a URL the demo chose |
| `share.open`        | Bottom sheet with "Copy link" and "Close"; replies `shared` or `dismissed`                                                                                                                                                               |
| `purchase.sheet`    | Store-style sheet with title and price; "Buy" shows a spinner for 1 s, then a check; replies `purchased` or `cancelled`                                                                                                                  |
| `biometric.prompt`  | Fingerprint dialog (Android look) or face prompt (iOS look); tap → `success: true`                                                                                                                                                       |
| `camera.capture`    | White shutter flash over the viewport for 150 ms, then `{ ok: true }` (the shim supplies the photo)                                                                                                                                      |
| `toast.show`        | Toast near the bottom for 2.5 s                                                                                                                                                                                                          |
| `location.icon`     | Shows or hides a location icon in the status bar                                                                                                                                                                                         |
| `app.route`         | Dispatches `screen`                                                                                                                                                                                                                      |
| `analytics.event`   | Ignored                                                                                                                                                                                                                                  |

### Session timer

At `session.maxMinutes` (default 10) the player shows **"Demo ended · Restart"**, removes the
iframe and dispatches `end` with reason `timeout`.

## Styling hooks

| Hook                     | Affects                                                   |
| ------------------------ | --------------------------------------------------------- |
| `--tapframe-frame-color` | Frame body colour (overrides `color`)                     |
| `--tapframe-accent`      | Accent colour (buttons, progress ring); default `#2563eb` |
| `--tapframe-controls-bg` | Controls row background                                   |
| `--tapframe-font`        | Font of the player's own UI                               |
| `::part(frame)`          | The frame drawing                                         |
| `::part(controls)`       | The controls row                                          |
| `::part(poster)`         | The poster                                                |
| `::part(stage)`          | The stage box                                             |

```css
tap-frame {
  max-width: 420px;
  --tapframe-frame-color: #2b2b2e;
  --tapframe-accent: #0f766e;
}
tap-frame::part(controls) {
  gap: 12px;
}
```

## Error states

| Code                  | When                                                     | Shown to the visitor                                                                                      |
| --------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `fetch-failed`        | The file request fails (or `src` is missing/invalid)     | "Couldn't load this demo." + **Retry**                                                                    |
| `too-large`           | Over 50 MB                                               | "This demo is too large to load."                                                                         |
| `runtime-timeout`     | No `runtime.ready` in 10 s / `runtime.loaded` in 20 s    | "Demo didn't start." + **Retry**                                                                          |
| `sw-unavailable`      | The browser blocks service workers in frames             | "This browser can't run the demo here." + **Open demo in a new tab** (only where `MessageChannel` exists) |
| `integrity`           | A hash check failed                                      | "This demo file is damaged."                                                                              |
| `unsupported-format`  | Unknown `format`, invalid file, unknown runtime error    | "Update the Tapframe player to play this demo."                                                           |
| `unsupported-src`     | A hosted id (`tf_…`)                                     | "Hosted demos aren't available yet."                                                                      |
| `same-origin-runtime` | `runtime-origin` equals the page origin or isn't http(s) | Console error for the developer; the visitor sees "This demo can't start."                                |

Each also dispatches `error` with `{ code, message }`.

## Phones and tablets

A phone frame inside a phone screen would be tiny, so on touch devices with a narrow screen
(`(pointer: coarse) and (max-width: 600px)`) the player shows a **card with an "Open demo" button**
instead of the frame. Tapping it opens the demo **full screen**:

- The overlay is a modal `<dialog>` covering the viewport. The app runs at the real screen size,
  with no frame and no scaling, and the page behind it can't scroll or be focused.
- Sheets, banners, toasts and the haptics shake are drawn inside the overlay.
- **Close demo** (a real button, focused when the overlay opens) or **Esc** closes it, removes the
  iframe and dispatches `end` with reason `user`. Focus goes back to the Open demo button.
- `autoplay="visible"` never opens the overlay by itself (it would take over the page while the
  visitor scrolls). The button or `player.start()` opens it.
- The mode is chosen when the demo opens and kept until it closes, so rotating a phone past 600 px
  resizes the app in place instead of reloading it.
- Touch input is native on these devices, so the client script doesn't emulate touch.

Nothing to configure: the same markup works on desktop and mobile.

## Several players on one page

Each player has its own iframe and its own session; demos don't share storage (but see
[Security › SEC-R1](../security.md#residual-risks): this is collision protection, not a security
boundary).

## React wrapper

```tsx
import { Tapframe } from '@tapframe/react';

<Tapframe
  src="/demos/my-app.tapframe"
  runtimeOrigin="https://run.yoursite.com"
  onScreen={(path) => console.log(path)}
/>;
```

`@tapframe/react` maps props to these attributes, events to callbacks, and its ref is the element.
It's safe in server components and has no hydration warnings. Full guide:
[React and Next.js](react.md).

## Test-only hook

`__testSessionMs` (a number on the element) shortens the session for E2E tests. It's honoured only
when `runtime-origin` is `localhost`, `127.0.0.1` or `[::1]`, may be set before the element is
defined, and is **not part of the public API**.
