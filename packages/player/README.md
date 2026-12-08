# @tapframe/player

The `<tap-frame>` web component. It draws a phone frame, loads a `.tapframe` file, runs the app in a
sandboxed iframe on a separate runtime origin, and acts out what the app asks of the phone (haptics,
notifications, share and purchase sheets, biometrics, camera, toasts) as system UI. No framework, no
runtime dependencies, under 40 KB gzipped.

## Install

```sh
npm install @tapframe/player@beta
```

```js
import '@tapframe/player'; // defines <tap-frame> (once)
```

Or without a bundler, use the standalone build `dist/player.js` (also exported as
`@tapframe/player/player.js`):

```html
<script src="./player.js"></script>
```

## Usage

```html
<tap-frame src="/demos/my-app.tapframe" runtime-origin="http://localhost:4281"></tap-frame>
```

In Phase 1 there is no hosted runtime: run `tapframe serve-runtime` (from the
[`tapframe`](https://www.npmjs.com/package/tapframe) CLI) and point `runtime-origin` at it. The
runtime origin must differ from the page's origin (`same-origin-runtime` error otherwise).

### Attributes

| Attribute        | Values                                                            | Default                                              |
| ---------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| `src`            | URL of the `.tapframe` file                                       | required                                             |
| `device`         | device preset key, or `none` for no frame                         | the manifest's, then `pixel-8`                       |
| `color`          | `black`, `silver`, `blue`                                         | `black`                                              |
| `autoplay`       | `visible`, `click`, `off`                                         | `click`                                              |
| `controls`       | comma list of `restart`, `back`, `rotate`, `device`, `fullscreen` | `restart,back`                                       |
| `poster`         | image URL                                                         | generic phone screen                                 |
| `scale`          | `fit` or a number                                                 | `fit`                                                |
| `theme`          | `light`, `dark`, `auto`                                           | `auto`                                               |
| `nav`            | `gesture`, `three-button` (Android look)                          | `gesture`                                            |
| `start-path`     | route to open                                                     | the manifest's `startPath`                           |
| `runtime-origin` | URL                                                               | `https://run.tapframe.dev` (not live: always set it) |

### JavaScript API

`ready` (Promise, resolves when the app has loaded), `start()`, `restart()`, `stop()`,
`navigate(path)`, `setDevice(key)`, `state` (`idle`, `loading`, `running`, `ended`, `error`).

### Events

`CustomEvent`s on the element: `ready`, `start`, `screen` (`detail.path`), `end` (`detail.reason`:
`timeout` or `user`; `detail.seconds`), `error` (`detail.code`, `detail.message`).

Error codes: `fetch-failed`, `too-large` (over 50 MB), `runtime-timeout`, `sw-unavailable`,
`integrity`, `unsupported-format`, `unsupported-src`, `same-origin-runtime`.

### Styling

Custom properties `--tapframe-frame-color`, `--tapframe-accent`, `--tapframe-controls-bg`,
`--tapframe-font`; parts `::part(frame)`, `::part(controls)`, `::part(poster)`. On phones and tablets
(coarse pointer, width ≤ 600 px) the player shows a card with an "Open demo" button that opens a
full-screen overlay.

Full reference: spec › **Player package**. React: [`@tapframe/react`](https://www.npmjs.com/package/@tapframe/react).

MIT licence.
