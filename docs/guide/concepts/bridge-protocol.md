---
title: Bridge protocol
description: Every postMessage between the player, the runtime and the app frame. Envelope, message types, payloads, replies, timeouts, origin rules, the worker-to-client message and the new-tab fallback.
order: 13
---

# Bridge protocol

The player (host page), the runtime page and the app frame talk only through `postMessage`. The
contract lives in `packages/schema/src/bridge.ts` and spec › Shared contracts › Bridge messages.

## Envelope

```ts
export type Envelope<T extends string, P> = {
  tapframe: 1;
  type: T;
  id: string; // random; replies have their own id
  replyTo?: string; // set only on replies: the request's id
  payload: P;
};
```

- **Requests and events** have no `replyTo`.
- **A reply** has the **same `type`** as its request, **its own `id`**, and `replyTo` = the request's
  `id`.
- Replies are matched to pending requests **only by `replyTo`**, never by `type`. A reply whose
  `replyTo` matches no pending request is ignored.

## Who accepts what

| Receiver       | Accepts a message only when                                                                                                                                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Player**     | `event.source` is **its own iframe's `contentWindow`** (or, for the new-tab hello only, the popup it opened) **and** `event.origin` is the runtime origin, **and** the envelope and payload pass hand-written checks (a test proves they agree with the schema). Replies are never accepted from the app: the player only sends them |
| **runtime.js** | it comes from `window.parent`; only `runtime.load` is handled, validated field by field                                                                                                                                                                                                                                              |
| **client.js**  | it comes from `window.parent` at `playerOrigin` (the origin that sent `runtime.load`); only `system.*` requests or replies matched by `replyTo`                                                                                                                                                                                      |

| Sender     | Posts with `targetOrigin`                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| Player     | the runtime origin (every message, `runtime.load` included)                                             |
| runtime.js | `runtime.ready`: `*` (no data). `runtime.loaded` / `runtime.error`: the origin that sent `runtime.load` |
| client.js  | `playerOrigin` from the boot data (`*` only when that origin was opaque)                                |

client.js and runtime.js always talk to `window.parent` (the player, or the tab shell in the
new-tab fallback), **never `window.opener`**.

## Message types

| Type                | Direction                                        | Payload                                                                                                                        | Reply                                          |
| ------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `runtime.ready`     | runtime → player                                 | `{ runtimeVersion }`                                                                                                           | none                                           |
| `runtime.load`      | player → runtime                                 | `{ file: ArrayBuffer, sessionId, device, platformLook, startPath? }` (file transferred)                                        | `runtime.loaded` or `runtime.error` (events)   |
| `runtime.loaded`    | runtime → player                                 | `{ manifest }`                                                                                                                 | none                                           |
| `runtime.error`     | runtime → player                                 | `{ code, message }`                                                                                                            | none                                           |
| `runtime.connect`   | tab shell ↔ player (new tab only)                | tab → player: `{}` (hello, posted to `window.opener`). Player → tab: `{ camera?: boolean }` with one `MessagePort` transferred | none                                           |
| `runtime.close`     | player → tab shell (new tab only, over the port) | `{}`: the demo stopped; the tab removes it and closes itself                                                                   | none                                           |
| `app.started`       | client → player                                  | `{ path, appBootMs? }` (`appBootMs`: ms from the app page's navigation start)                                                  | none                                           |
| `app.route`         | client → player                                  | `{ path }`                                                                                                                     | none                                           |
| `system.back`       | player → client                                  | `{}`                                                                                                                           | none                                           |
| `system.navigate`   | player → client                                  | `{ path }`                                                                                                                     | none                                           |
| `system.reset`      | player → client                                  | `{}`                                                                                                                           | none; the next `runtime.ready` acknowledges it |
| `haptics.impact`    | client → player                                  | `{ style: 'light' \| 'medium' \| 'heavy' }`                                                                                    | none                                           |
| `haptics.notify`    | client → player                                  | `{ type: 'success' \| 'warning' \| 'error' }`                                                                                  | none                                           |
| `notification.show` | client → player                                  | `{ title, body, icon? }`                                                                                                       | none                                           |
| `share.open`        | client → player                                  | `{ title?, text?, url? }`                                                                                                      | `{ action: 'shared' \| 'dismissed' }`          |
| `purchase.sheet`    | client → player                                  | `{ productId, title, price }`                                                                                                  | `{ result: 'purchased' \| 'cancelled' }`       |
| `biometric.prompt`  | client → player                                  | `{ reason }`                                                                                                                   | `{ success: boolean }`                         |
| `camera.capture`    | client → player                                  | `{ source: 'camera' \| 'library' }`                                                                                            | `{ ok: true }` (the shim supplies the photo)   |
| `toast.show`        | client → player                                  | `{ text }`                                                                                                                     | none                                           |
| `location.icon`     | client → player                                  | `{ active: boolean }`                                                                                                          | none                                           |
| `analytics.event`   | client → player                                  | `{ name, props? }`                                                                                                             | none                                           |

Field rules:

- `sessionId` matches `^[A-Za-z0-9_-]{16,128}$`. The player generates it with
  `crypto.getRandomValues` (128 bits as 32 hex chars), new for every load and restart.
- `startPath` (in `runtime.load`) and `path` (in `system.navigate`) must start with one `/`, not
  `//`, and contain no backslash or control characters; at most 2048 characters. Anything else is
  ignored (navigate) or replaced by `/` (start).
- `device` and `platformLook` in `runtime.load` are passed to `session.js` for information only.
- `runtime.loaded` and `runtime.error` are events (no `replyTo`); the player ties them to its own
  iframe through `event.source`.

## Replies and timeouts

Only four types expect a reply. If none arrives within **60 s**, the request resolves with its
timeout value:

| Request            | Timeout value                   |
| ------------------ | ------------------------------- |
| `share.open`       | `{ action: 'dismissed' }`       |
| `purchase.sheet`   | `{ result: 'cancelled' }`       |
| `biometric.prompt` | `{ success: false }`            |
| `camera.capture`   | `{ ok: true }` (its only value) |

Every other `send()` resolves at once with `undefined`.

The same values are used when there is no player at all (the app runs outside a demo), when the
reply is not a value its type allows, or when the payload can't be cloned. Shims never throw or
reject because of the bridge.

These constants exist in four places that must agree: `@tapframe/schema` (`TIMEOUT_REPLIES`,
`REPLY_TIMEOUT_MS`), client.js (`client/bridge.ts`), `@tapframe/bridge-client` and the Dart bridge.
Unit tests check the TypeScript copies against the schema; the Dart bridge has its own tests.

## Error codes in `runtime.error`

| Code                 | When                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------ |
| `sw-unavailable`     | The service worker can't register or take control, or the session couldn't be stored |
| `integrity`          | A hash doesn't match, a hash or file is missing, or a zip limit is exceeded          |
| `unsupported-format` | Not a valid format-1 file, or an invalid `runtime.load` payload                      |
| `too-large`          | The file is over 50 MB                                                               |

The player maps unknown codes to `unsupported-format`. Full list: [Error codes](../reference/error-codes.md).

## Worker → client: `network.miss`

Not a bridge message. When the service worker answers a request with a 503 (not recorded, not
allowed live), it tells the app frame:

```js
client.postMessage({ tapframe: 1, type: 'network.miss', payload: { url } });
```

`url` is **origin + path only**: query strings may carry personal data (SEC-C16). client.js forwards
it to the player as `analytics.event { name: 'network.miss', props: { url } }`. In Phase 1 the player
ignores analytics events.

## Other `analytics.event` names

| Name           | Sent by                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `app.error`    | client.js, for `window.onerror` and `unhandledrejection`: `{ message }` (≤ 200 chars, ≤ 20 per page) |
| `network.miss` | client.js, forwarding the worker's message                                                           |

## Runtime ↔ worker messages (internal)

Not part of the bridge contract; used only inside the runtime origin:

| Message                               | From       | Purpose                                                                                      |
| ------------------------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| `{ type: 'claim' }`                   | runtime.js | ask the worker to `clients.claim()` (Firefox repeat visits)                                  |
| `{ type: 'cleanup' }` + port          | runtime.js | delete expired sessions, orphan caches, stale IndexedDB; replies `{ ok }`                    |
| `{ type: 'session.files', … }` + port | runtime.js | store a session; accepted only from `/runtime.html`; replies `{ ok, error?, cacheWriteMs? }` |
| `{ type: 'session.ended' }`           | client.js  | delete the sender's own session's IndexedDB databases                                        |

## New-tab fallback

Used only when the browser blocks service workers in frames (`sw-unavailable`) and the visitor
clicks **"Open demo in a new tab"**. Designed so **demo code never gets a reference to the host
page** (SEC-R11; otherwise demo code could do `opener.location = …`, reverse tabnabbing).

```mermaid
sequenceDiagram
  participant P as Player (host page)
  participant T as Tab shell (runtime.html, top level)
  participant F as Runtime frame (runtime.html in an iframe inside the tab)
  P->>T: window.open(runtime.html)
  T->>P: runtime.connect {} (to window.opener)
  P->>P: accept only if source = the popup it opened and origin = runtime origin
  P->>T: runtime.connect { camera } + MessagePort (targetOrigin = runtime origin)
  T->>T: window.opener = null (must stay null, else report sw-unavailable and stop)
  T->>F: create same-origin iframe (player's sandbox, allow="camera" or "camera 'none'")
  F->>T: runtime.ready
  T->>P: relayed over the port
  P->>T: runtime.load (over the port)
  T->>F: relayed (file transferred)
  Note over P,F: From now on the player uses the port only; it never posts to the tab's window again
  P->>T: runtime.close (stop() or session timer)
  T->>T: remove the frame, close itself
```

Rules:

- The shell accepts only the player's answer from its opener, then severs the opener **before any
  demo code exists**.
- No connect within **10 s** → the shell severs the opener and runs nothing.
- The shell relays only messages from its own frame's window at the runtime origin.
- `stop()` and the session timer send `runtime.close` over the port; the tab ends the demo and closes
  itself (the host can't, once the opener is severed).
- Restart in the tab: no `runtime.ready` within 3 s → `runtime-timeout` (there's no iframe to
  re-create).
- Without `MessageChannel` the player doesn't offer the fallback.
- Residual (accepted): the tab stays in the host's browsing context group (inherent to
  `window.open` without `noopener`).

## Adding or changing a message

A message type is a **shared contract**. To add or change one:

1. Update spec › Shared contracts › Bridge messages.
2. Update `packages/schema/src/bridge.ts` (`MessagePayloads`, and `ReplyPayloads` +
   `TIMEOUT_REPLIES` if it has a reply) and its tests.
3. Update the hand-written checks: player `lib/bridge.ts` (`PAYLOAD_CHECKS`), client.js
   `client/bridge.ts` (`TIMEOUT_REPLIES`), `bridge-client` (`TIMEOUT_REPLIES`, `VALID_REPLY`) and
   the Dart bridge. Their agreement tests must pass.
4. Make the player act it out (`element.ts` › `#act`), with visual tests if it draws UI.
5. Log the change in `docs/DECISIONS.md`.
