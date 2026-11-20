# Tapframe — Architecture (Phase 1)

Status: draft for review · 2026-11-20. This summarizes the spec's architecture and adds the implementation decisions needed to start. Contract changes marked _(pending C#)_ depend on approval of the item in [ANALYSIS.md §3](ANALYSIS.md#3-contradictions-and-gaps-found-in-the-spec).

## 1. Shape of the system

```
 BUILD TIME (developer machine)                      RUN TIME (visitor browser)
 ┌─────────────────────────────────┐                 ┌──────────── host page (any origin, e.g. :4280) ───────────┐
 │ tapframe CLI                    │                 │  <tap-frame src="app.tapframe" runtime-origin=":4281">   │
 │  ├ config (zod, @tapframe/schema)│                │   shadow DOM: frame SVG · status bar · sheets/banners    │
 │  ├ adapter-expo / adapter-flutter│   .tapframe    │   fetch(src) → ArrayBuffer ── postMessage(runtime.load) ─┐│
 │  │   temp copy → framework build │ ────────────▶  │   ◀── bridge messages (haptics, share, purchase …) ─────┐││
 │  │   native modules → shims      │   (zip)        └────────────────────────────────────────────────────────┼┼┘
 │  ├ core.injectClient(webDir)     │                 ┌──── sandboxed iframe on RUNTIME ORIGIN (:4281) ───────┼┼┐
 │  └ core.pack → manifest+hashes   │                 │ runtime.html/js: register sw.js, unzip, validate,     │││
 └─────────────────────────────────┘                 │   sha256 check, files → SW, location.replace(/app/…)  │◀┘│
                                                      │ sw.js: Cache Storage per session, routing, CSP,       │  │
                                                      │   session.js, HAR replay                              │  │
                                                      │ app frame: session.js → client.js → compiled app      │──┘
                                                      │   (shims call window.__tapframe.send)                 │
                                                      └───────────────────────────────────────────────────────┘
```

Trust boundary: the host page never runs app code, and the app never touches the host page. The only channel is `postMessage` with source + origin checks on both sides. The runtime origin must differ from the host origin; the player refuses otherwise (`same-origin-runtime`).

## 2. Package dependency graph

```
schema ◀── core ◀── cli ──▶ adapter-expo ──▶ (assets) shims-react-native ──▶ bridge-client
  ▲                  │  └─▶ adapter-flutter ─▶ (assets) dart/tapframe_shims
  │                  └─▶ (assets) runtime, player, devices, apps/playground   (served by preview)
  ├── runtime (bundles schema validation + fflate)
  ├── player  ──▶ devices
  └── react   ──▶ player
```

Rules:

- `schema` has no internal dependencies. Every package takes contract types from it, so nothing is redefined anywhere else.
- `bridge-client` depends only on the `window.__tapframe` global contract (types from `schema`, erased at build time).
- `player` and `runtime` ship zero runtime dependencies besides fflate (runtime) and whatever validation fits the budget.
- The CLI reaches build artifacts of other packages through a build-time copy into `packages/cli/assets/` (`rn-shims/`, `dart-shims/`, `runtime-preview/`), never through runtime imports. This keeps Phase 2's single-binary option open.

## 3. Key flows

**Build** follows spec pipeline steps 1–10. Implementation notes:

- Temp workspace `<project>/.tapframe/build-<buildId>/`. On Windows, `node_modules` is linked with a junction (risk R3).
- Adapters are pure orchestration around `execa`. Every generated file (config wrapper, metro wrapper, shim map, `pubspec` overrides, `tapframe_main.dart`) comes from a pure function, so it can be unit-tested without a toolchain.
- Metro `resolveRequest`: (a) a shimmed package goes to the absolute shim path; (b) a request coming _from_ a shim file is resolved as if it came from the project root, so `react` and `react-native` resolve to the app's own copies (risk R2).

**Play session** follows spec Runtime "Session flow" steps 1–8 and Player "Lifecycle" steps 1–7.

- Restart _(pending C9)_: `system.reset` → frame reloads `runtime.html?reset=1` → `runtime.ready` → player sends `runtime.load` again with a new `sessionId`. No `runtime.ready` within 3 s → the iframe is re-created.

**Bridge call** (e.g. purchase): shim → `bridge-client` → `__tapframe.send('purchase.sheet', …)` → `parent.postMessage(envelope)` → the player validates source, origin and envelope → draws the sheet → replies with `replyTo = id` → the client resolves the promise. No reply after 60 s resolves as cancelled or dismissed.

## 4. Implementation decisions (Milestone 0)

| Topic               | Choice                                                                                              | Status                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| CLI framework       | **citty**                                                                                           | Decided (D1)                                                                     |
| zod major           | **zod 4**, `.prefault({})` for object defaults; `zod/mini` in runtime/player if the budget is tight | Decided (D8)                                                                     |
| pnpm                | **pnpm 10**, pinned via `packageManager`, `pnpm.onlyBuiltDependencies`                              | Decided (D2)                                                                     |
| Git hooks           | `simple-git-hooks` + `lint-staged`                                                                  | Decided (D3)                                                                     |
| Local servers       | Node `http` built in, no framework                                                                  | Two static servers with a few headers; no dependency needed.                     |
| Spinner             | Hand-written (~30 lines) on picocolors                                                              | The spec says "tiny spinner"; avoids a dependency.                               |
| Build IDs           | ULID (hand-written, ~20 lines) or the `ulid` package                                                | The spec gives ULID as an example; `nanoid` is already implied for envelope ids. |
| Test servers in E2E | Playwright `webServer` runs `tapframe preview --no-open --file …`                                   | Matches the spec's E2E setup.                                                    |

## 5. Testing architecture

- **Unit (Vitest):** node environment for schema/core/cli/adapters/runtime pure functions; jsdom for the player. Logic in `sw.js`, `client.js` and the player is extracted into pure modules (HAR key, routing decision, session map, scaling, clock, state machine, message validation) so most behaviour is unit-tested without a browser.
- **E2E (Playwright, 3 browsers):** build the fixture once per run, serve with `preview`, run the 14 scenarios. Network replay asserts with route interception that no request reaches `api.fixture.test`.
- **Visual:** `toHaveScreenshot` of the player chrome with the iframe replaced by a solid colour.
- **Budgets:** `size-limit` per artifact, wired in from the first M1 player and runtime builds.
- **CI:** `ci.yml` (lint, typecheck, unit, build, size) on ubuntu + windows; `e2e.yml` (Expo fixture from M1, Flutter fixture from M2).
