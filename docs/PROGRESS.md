# Tapframe — Implementation Log

One entry per task, newest first, written when the task's checks pass. The task list and status board are in [ROADMAP.md](ROADMAP.md); decisions are in [DECISIONS.md](DECISIONS.md).

Each entry records: requirement · plan · files affected · changes made · tests performed · test results · remaining issues · approval.

---

## Hidden scrollbars; one build plays as any phone (2026-12-08)

**Status:** ☑ done (user requests while previewing their own app).

**Changes:** client.js hides desktop scrollbars inside the demo. The player's look follows the chosen device; new `look` attribute and React prop; the file's manifest is read before the first `runtime.load`; `tapframe preview --device/--look`; the playground shows all controls. Spec (client script › phone feel, player attributes, CLI preview) and guide pages updated.

**Tests and results:** runtime unit 216/216, player unit 91/91 (3 new), React 14/14, CLI incl. a new preview test; root test 22/22, typecheck 24/24, lint 13/13, format clean. Checked in Chromium with the user's own Android build: plays as iPhone 16 (iOS chrome), switches live to Galaxy S24.

**Remaining limitations:** player E2E (incl. visual snapshots) not yet re-run: port 4280 was in use by the user's preview. A device switched mid-session keeps the app's look font until restart.

---

## Developer guide (user-facing) and Phase-wording cleanup (2026-12-08)

**Status:** ☑ done, committed with the user's approval.

**Requirement:** user request: detailed docs for developers who use Tapframe, with summaries and code snippets; remove every mention of the second (business) phase.

**Files:** `docs/guide/` (index, introduction, project status, quick start, concepts, guides incl. new `shims.md`, `react.md`, `deployment.md`, `troubleshooting.md`; `security.md`; `reference/error-codes.md`, `reference/glossary.md`); spec, `docs/{ANALYSIS,ARCHITECTURE,DECISIONS,PROGRESS,SECURITY}.md`, `packages/player/{README.md,src/element.ts,src/lib/attributes.ts}`, `packages/runtime/README.md`.

**Tests and results:** every relative link and anchor in `docs/guide` resolves; `format:check` clean; lint 13/13; player unit 88/88.

**Remaining limitations:** contributor internals pages not written (listed in `docs/guide/WORK-STATUS.md`).

---

## M3.6: READMEs, local quick start, npm publish prep (2026-12-08)

**Status:** ☑ done in speed mode. Written by a subagent in a worktree (left uncommitted), applied to main and verified.

**Requirement:** ROADMAP M3.6. Acceptance: a reviewer follows only the quick start; checked in the M3.7 final run.

**Files:** `README.md`, `LICENSE`; `packages/*/README.md`, `LICENSE` in public packages; every `package.json` (version, licence, keywords, `files`, `publishConfig`, engines); `packages/runtime/e2e/smoke.spec.ts`.

**Tests and results:** root build 11/11, typecheck 24/24, lint 13/13, test 22/22, format clean; runtime smoke E2E 54 passed (1 WebKit retry); `pnpm -r publish --dry-run`: 8 packages packed (`tapframe` 554 kB, 234 files).

**Remaining limitations:** copyright holder to confirm; real publish by the user.

---

## M3.7: sample apps for the Phase 1 final acceptance (2026-12-08)

**Status:** ☑ passed 2026-12-08, awaiting user approval. Sample apps `79a086d`; final run on a fresh clone of main (`0aed65b`).

**Requirement:** ROADMAP M3.7, with D6/D7: the sample apps replace MommyColor and the user's Flutter app.

**Files:** `examples/expo-sample/`, `examples/flutter-sample/`, `examples/acceptance/` (page on :5173, `build.mjs`, `serve.mjs`, Playwright check); `pnpm-workspace.yaml`; spec Phase 1 acceptance wording. DECISIONS M3.7-a…d.

**Tests and results:** fresh `git clone` of main, following only the quick start (`pnpm install --frozen-lockfile`, `pnpm build`, `npm ci` in expo-sample, Flutter 3.50.1): both demos built (expo 342 KB, flutter 13.9 MB); `pnpm --filter @tapframe/acceptance e2e` **30 passed** (3 browsers). Full regression on main: build 11/11, typecheck 24/24, lint 13/13, test 22/22, format clean.

**Remaining limitations:** same machine, not a new one (Node, pnpm store and Flutter already present); WebKit is Playwright on Windows, not real Safari/iOS (D9); CI never run (D4). A fresh `pnpm install` prints a harmless WARN that the `tapframe` bin can't be linked before the first build.

---

## M3.3: Expo adapter monorepo support (2026-12-08)

**Status:** ☑ done in speed mode (user, 2026-12-07). Built by a subagent in a worktree, cherry-picked (`58e0875`), verified after merge; one bug fixed (`958428f`).

**Requirement:** ROADMAP M3.3; spec › Expo adapter › Monorepos. Acceptance: a fixture inside a workspace builds and plays. **Met** (npm workspace, 3 browsers).

**Files:** `packages/adapter-expo/src/{monorepo.ts, monorepo.test.ts, build.ts, index.ts, project.ts, toolchain.ts}`; `fixtures/expo-monorepo/`; `packages/cli/{playwright.expo-monorepo.config.ts, e2e/expo-monorepo/}`; `.github/workflows/e2e.yml`. Spec (scan, build step 2, Monorepos, Known risks, Fixture apps), DECISIONS M3.3-a…e, SECURITY.

**Changes:** workspace detection and member expansion; Node-style lookup to the workspace root; Metro `watchFolders`/`nodeModulesPaths`; `@expo/metro-runtime` via expo under pnpm. Post-merge fix: `resolveFromProject` no longer uses `createRequire` (it honoured `NODE_PATH`, which pnpm shims set to tapframe's store).

**Tests and results:** adapter-expo unit 68/68 (was 67/68 before the fix); root build 11/11, typecheck 24/24, lint 13/13, format clean; `e2e:expo-monorepo` **12 passed** (4 tests × 3 browsers).

**Remaining limitations:** pnpm/yarn/bun workspaces unit-tested only; CI never run (D4).

---

## M3.4: `@tapframe/react` + `fixtures/next-basic` (C18) (2026-12-08)

**Status:** ☑ done in speed mode (user, 2026-12-07). Built by a subagent in a worktree, reviewed and cherry-picked.

**Requirement:** ROADMAP M3.4; spec › React wrapper. Acceptance: renders in a Next.js App Router page with no hydration warnings; events mapped; listeners removed on unmount. **Met** in `next dev` and `next start`, 3 browsers.

**Files:** `packages/react/src/{tapframe.tsx, jsx.ts, index.ts, tapframe.test.tsx, ssr.test.tsx}`, `tsup.config.ts`, `vitest.config.ts`, `package.json`, `tsconfig.json`; `fixtures/next-basic/` (app `/` and `/plain`, `scripts/make-demo.mjs`, `e2e/serve.mjs`, `e2e/react.spec.ts`, `playwright.config.ts`); `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `eslint.config.js`, `.prettierignore`, `.github/workflows/e2e.yml`. Spec (@tapframe/react, Fixture apps), DECISIONS M3.4-a…f, SECURITY.

**Changes:** `'use client'` `forwardRef` component; dynamic player import in `useEffect`; fixed attribute table, strings only; 5 event listeners with exact callback arguments; ref = the element; JSX `IntrinsicElements` type; ESM + CJS + d.ts with a `'use client'` banner; 877 B gz (limit 1 KB).

**Tests and results:** react unit 14/14 (mapping, omission, no markup parsing, events, unmount cleanup, ref API, import after mount, hydration with no warnings, SSR with booby-trapped browser globals); root lint 12/12, typecheck 22/22, test 21/21, build 11/11, format clean; fixture E2E **30 passed** (5 tests × 3 browsers × dev/prod). React 18.3.1 checked by hand (SSR, hydration, events, unmount, ref, d.ts).

**Remaining limitations:** no React 18 run in CI; ref methods throw before the element is defined; fixture E2E needs root `pnpm build` first; lockfile grew by about 610 lines (Next).

---

## M3.2: `tapframe record` (HAR recording proxy, `--hosts`) (2026-12-08)

**Status:** ☑ done in speed mode (user, 2026-12-07). Built by a subagent in a worktree, reviewed and cherry-picked (`4f8a2fa`).

**Requirement:** ROADMAP M3.2; spec › CLI › Commands (`record`). Acceptance: the recorded HAR replays the fixture's request in E2E. **Met for both fixtures** (recorded through the real Expo and Flutter dev servers, then built and replayed).

**Files (37):** core `src/har-key.ts` (new export `@tapframe/core/har-key`), `adapter.ts` (`DevServerCommand`, optional `devServer`), `secrets.ts` (`stage`), `inject.ts` (`injectScriptsHtml`); runtime `src/lib/har.ts`; adapter-expo and adapter-flutter `src/dev-server.ts`; cli `commands/record.ts`, `record-proxy.ts`, `recorder-script.ts`, `har-record.ts`, `har-file.ts`, `dev-server.ts`, `cli.ts`, `serve.ts`, `e2e/record/record.spec.ts`, `playwright.record.config.ts`; `.github/workflows/e2e.yml`, `eslint.config.js`; tests. Spec (Commands row, new Recording section, Adapter interface, HAR replay, End-to-end row), DECISIONS M3.2-a…h, SECURITY.

**Tests and results:** root lint 11/11, typecheck 20/20, test 20/20, format clean; cli 164 tests (new: har-record 34, har-file 11, recorder-script 9, record-proxy 15, record 20), core 161, runtime 216 unchanged; `e2e:record` **4 passed** (Expo record 1.3 min, replay 1.3 min; Flutter record 4.6 min, replay 2.1 min). The E2E asserts one entry, no `x-api-key`/`set-cookie` in the file, neither secret value in the file or terminal output, a second run without `--force` exits 2 and leaves the file unchanged, and replay with every external request blocked.

**Remaining limitations:** no `record.hosts` config key; not recorded: workers, service workers, `sendBeacon`, WebSockets/EventSource, `<img>`/`<script>` loads; CORS-filtered response headers, opaque responses impossible; `responseType: 'json'` XHR bodies re-serialised; multipart/stream/binary request bodies skipped; assumes no restrictive CSP on the dev page; E2E Chromium only; POSIX code paths run only on Windows; bare React Native without Expo unsupported.

---

## M3.5: Remaining RN shims: react-native-purchases, expo-apple-authentication, expo-sensors (2026-12-08)

**Status:** ☑ done in speed mode (user, 2026-12-07: finish Phase 1 with subagents, no per-task approval stop). Built by a subagent in a worktree, reviewed and cherry-picked by the coordinator (`2c66273`).

**Requirement:** ROADMAP M3.5; spec › Shims, React Native module map. Acceptance: fixture buttons work; tests pass.

**Files:** `packages/shims-react-native/src/shims/{purchases.ts, auth.ts, sensors.ts (new)}`, `tsup.config.ts`, `src/api.test.ts`, `src/behavior.test.ts` (~20 new); `packages/cli/e2e/expo/expo.spec.ts` (+4); `fixtures/expo-basic/{app/index.tsx, tapframe.config.json, README.md, package.json, package-lock.json}`; spec (Shim ids rows, Fixture apps, End-to-end rows), DECISIONS M3.5-a…f, SECURITY.

**Changes:** RevenueCat `Purchases` default export (offerings, purchases, customer info, users, enums as statics and named exports) sharing state with react-native-iap; Apple sign-in (credential per scope, refresh/sign-out/credential state, `formatFullName`, revoke listener, numeric enums, `AppleAuthenticationButton`); new `sensors` shim (Accelerometer, Gyroscope, Magnetometer, Barometer, MagnetometerUncalibrated at ≤ 10 Hz from `options.values`). Fixture: Subscribe, Restore, Apple button, Sensors.

**Tests and results (rebased on 82fb6bb):** root build/lint/typecheck/test exit 0, format clean; shims-react-native 84 tests (was 59); `tapframe doctor` on the fixture: 6 work on web, 13 shimmed, 0 blocking; Expo E2E 49 passed, 2 skipped (first-load only in Chromium, by design), the 4 new tests in 3 browsers (Playwright on Windows, not real Safari, D9). An earlier run under load missed Firefox Loads' 5 s budget once; clean rerun passed.

**Remaining limitations:** not covered: RevenueCat virtual currencies, paywalls, ad tracker; expo-sensors `DeviceSensor` base class; DeviceMotion/LightSensor/Pedometer don't emit. Simplified: intro offers, purchases per session not per user, no Apple logo on the button. iOS-look sensor sign and `APP_STORE` not device-checked. 3 fixture Expo packages were already behind SDK 58's expected versions.

---

## M3.1: Phone/tablet full-screen overlay mode (2026-12-07)

**Status:** ☑ approved by the user 2026-12-07 ("approved current phase"), with M3.1-a…d (approved up front 2026-12-04) and M3.1-e, M3.1-f. Committed on its own.

**Requirement:** ROADMAP M3.1, spec › Player › Phones and tablets; E2E "Mobile mode". Acceptance: Mobile mode E2E passes; page scroll locked while open; iframe never reparented. User requirements (2026-12-04): explicit page-scroll lock with exact restore (not only `showModal()`), accessible focus (dialog name, initial focus, keyboard close button, focus back to Open demo); iframe lifecycle unchanged, one `end` (user) per stop, desktop behaviour unchanged.

**Plan:** mode detection + scroll lock helper → poster card and modal overlay in the element → unit tests → player mobile E2E → Expo and Flutter Mobile mode E2E → regression (player desktop + visual, runtime, size) → spec, DECISIONS, SECURITY, ROADMAP.

**Files**

- `packages/player/src/lib/mobile.ts` (new), `src/lib/mobile.test.ts` (new, 4 tests)
- `packages/player/src/element.ts`, `src/element.test.ts` (+14 tests), `src/ui/styles.ts`, `src/ui/icons.ts`
- `packages/player/e2e/mobile.spec.ts` (new, 7 tests), `e2e/pages/players.html` (viewport meta), `e2e/player.spec.ts` (selectors scoped to the frame's `.screen`, see below)
- `packages/cli/e2e/expo/mobile.spec.ts`, `packages/cli/e2e/flutter/mobile.spec.ts` (new, 1 test each × 3 browsers)
- Spec › Phones and tablets; DECISIONS M3.1-a…f; SECURITY; ROADMAP

**Changes**

- `MOBILE_QUERY` = `(pointer: coarse) and (max-width: 600px)`, checked when the demo opens and kept until it closes (M3.1-a); the frame or the card is chosen again only while idle.
- Poster card `.mcard` with an "Open demo" button instead of the frame. The overlay is a `<dialog>` opened with `showModal()` (top layer, page inert), named "<app name> demo", with its own viewport, system-UI layer, loading ring and card, and a "Close demo" button that gets initial focus. The iframe is created directly inside the overlay viewport and never moved.
- `stop()`, the close button, Esc (`cancel`) and a `close` from elsewhere all end once with reason `user`, close the overlay, unlock scroll and return focus to Open demo (M3.1-d). `autoplay="visible"` never opens the overlay (M3.1-b); "Demo ended" and error cards show inside it (M3.1-c).
- Scroll lock (M3.1-e): `overflow: hidden` and `overflow-anchor: none` (`!important`) on `<html>` and `<body>`, counted across players, page's own inline values and priorities restored exactly on the last close and on disconnect. The E2E had found the page moving 40 → 51 px while the app loaded: the name arriving in the card moved the Open demo button and scroll anchoring followed it; the card now keeps room for the name, and anchoring is off while locked.
- E2E scroll check (M3.1-f): real touch drag (Chromium, CDP) or wheel (Firefox); WebKit checks styles and position only.
- **Found at re-verification (2026-12-07):** the overlay's second `.viewport` and `.card` made 9 desktop tests × 3 browsers fail on Playwright strict mode (`locator('.card')` resolved to 2 elements). Product behaviour was fine; the 6 selectors in `player.spec.ts` are now scoped to `.screen`.

**Tests and results (2026-12-07, Windows, Playwright emulation)**

| Check                                              | Result                                                                                                                                                                                                                                                    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Player unit tests                                  | 88/88 (70 existing unchanged + 18 new)                                                                                                                                                                                                                    |
| Player typecheck, lint, format                     | ✔                                                                                                                                                                                                                                                         |
| Size                                               | player.js 14.68 kB gz of 40 kB                                                                                                                                                                                                                            |
| Player E2E (desktop + visual + mobile, 3 browsers) | 104 passed, 36 skipped (visual in Firefox/WebKit, by design), 4 failed on first run, all 4 passed on rerun (timing under load: 5 agents building in parallel; the haptics "shaking" class lives 200 ms). Before the selector fix: 27 strict-mode failures |
| Expo Mobile mode E2E                               | 3/3                                                                                                                                                                                                                                                       |
| Flutter Mobile mode E2E                            | 2/3 first run (WebKit app load > 15 s under load), WebKit rerun ✔                                                                                                                                                                                         |
| Runtime E2E (regression)                           | 53/54; the one failure, WebKit `system.reset deletes the session’s databases…`, is flaky (2/3 in an isolated repeat) and pre-existing: `packages/runtime` is unchanged and this suite doesn't load the player. Recorded as an open test-stability issue   |

**Security:** see SECURITY.md 2026-12-05 (M3.1): no new input, no network or postMessage change; the player now writes inline `overflow`/`overflow-anchor` on the host's `<html>`/`<body>` while open and restores them exactly. Residual: a host script changing its own inline `overflow` while the overlay is open gets the pre-open value back on close; page scripts can still scroll a locked page.

**Remaining limitations:** Playwright emulation on Windows only, no real iPhone/iPad/Android (D9); no status bar in the overlay (location and reduced-motion vibration icons not shown there); the floating close button can cover the app's top-right corner; older iOS Safari may ignore `overflow: hidden` for touch scrolling (untested); several E2E tests are timing-sensitive under heavy CPU load (rerun passes).

---

## M2.6: `fixtures/flutter-basic` + Flutter E2E in `e2e.yml` (2026-12-03)

**Status:** ☑ approved 2026-12-04 with M2.6-a…d (M2.6-e decided by the user: Loads is an expected failure in Firefox). Committed on its own. Milestone 2 complete.

**Requirement:** ROADMAP M2.6, spec › Testing › Fixture apps, End-to-end, First-load measurement, GitHub Actions. Acceptance: all applicable E2E scenarios pass in 3 browsers, including drag scroll.

**Plan:** create the fixture (Flutter 3.50.1, exact versions, same screens and buttons as expo-basic) → check how Flutter's semantics DOM can be tested inside the player → Playwright suite mirroring the Expo one (`e2e:flutter`) → Flutter first-load measurement (settles M2.1-g's first-frame detection) → `e2e.yml` → fix what the suite finds.

**Files:**

- `fixtures/flutter-basic/` (new; replaces `.gitkeep`): `pubspec.yaml` (exact versions), `pubspec.lock`, `lib/main.dart`, `web/` (from `flutter create --platforms web`), `tapframe.config.json`, `demo/storage.json`, `demo/network.har` (same as Expo's), `README.md`, `analysis_options.yaml`, `.gitignore`, `.metadata`.
- `packages/cli/e2e/flutter/` (new): `serve-fixture.mjs`, `helpers.ts`, `flutter.spec.ts` (13 tests), `loads.spec.ts`, `first-load.spec.ts`; `packages/cli/playwright.flutter.config.ts` (new); `packages/cli/package.json` (`e2e:flutter`).
- `packages/runtime/src/client/routes.ts` (toast once per excluded path within 1 s), `client.test.ts` (+1 test).
- `.github/workflows/e2e.yml`: `subosito/flutter-action` pinned to commit SHA `1a44944…` (v2.23.0) (3.50.1, cached) + `pnpm --filter tapframe e2e:flutter`.
- Spec (client.js › 5, Fixture apps, First-load measurement, GitHub Actions), DECISIONS (M2.6-a…e), ROADMAP, SECURITY.

**Changes:**

- **Fixture:** home screen with Haptics, Notify, Camera, Location, Share, Buy, Sign in, Biometric, Sensors (each writes `<Label>: <result>`), a `shared_preferences` counter seeded to 3, a `package:http` fetch answered by the HAR, "Demo: true" from `Tapframe.isDemo` (path dependency on `dart/tapframe_flutter`), links to `/details` and `/settings/delete-account` (path URL strategy), and 60 list rows. Semantics always on; widgets tagged with `Semantics(identifier:)` (M2.6-d). `flutter analyze` clean; `tapframe doctor`: 3 work on web, 10 shimmed, 0 blocking; `tapframe build`: 13.9 MB.
- **Suite:** the Expo scenarios (Loads, Haptics, Notification, Share, Purchase, Camera, Storage, Network replay, Routing, Excluded route, Timeout, Two demos) plus Drag scroll (Flutter row) and one test for Location / Sign in / Biometric / Sensors. Mobile mode stays M3.1, as for Expo.
- **Bug found and fixed (M2.6-b):** an excluded Flutter route showed two toasts: Flutter's Navigator 1 history writes the route with `replaceState`, then again with `pushState` after client.js's `history.back()`. Both still go back (needed to land on home); the toast now shows once per path within 1 s.
- **Measurement findings (M2.6-c):** Playwright tracing added ~1.6 s per load (it records the 13.9 MB download), so timing tests run without tracing; the first-load test does one uncounted warm-up run because it runs first. First frame = Flutter's `flutter-first-frame` event.
- **Test-only fix:** in Two demos, p0 is scrolled out of view after p1 starts and Playwright doesn't scroll the page for a node inside Flutter's semantics tree, so the test scrolls p0 into view first.

**Tests and results:**

- **Flutter E2E, fresh build through `serve-fixture.mjs` (as CI runs it), Playwright 1.65.1 on Windows, Flutter 3.50.1:** 42 passed, 1 failed, 2 skipped (first-load is Chromium-only). All 13 functional scenarios pass in Chromium, Firefox and WebKit, including Drag scroll (title moves > 100 px, nothing tapped) and Excluded route (one toast). Loads passes in Chromium (3.0 s) and WebKit (4.5 s) and **fails in Firefox** (title not visible within 5 s).
- **Loads timing, warm browser, no tracing, median of 5 (click → `app.started` / first frame / title):** Chromium 2.1 / 2.8 / 2.9 s; Firefox 6.6 / 7.1 / 7.2 s; WebKit 3.2 / – / 4.0 s (`flutter-first-frame` not observed in Playwright WebKit). Loads repeated 3× per browser: Chromium 3/3, WebKit 3/3, Firefox 1/3.
- **First load, Chromium (spec measurement):** median `app.started` **2.1 s**, first frame **2.7 s** (≤ 3 s on both in this run; Spike 2 had 2.6 / 4.0 s); breakdown fetch 154 · unzip + hash 882 · cache write 308 · app boot 438 ms. Repeated before the commit (below): the first frame was over 3 s in both later runs.
- Runtime E2E (client.js change): 54 passed in 3 browsers (WebKit's live-mode cookie test is the known expected failure, SEC-R10). Expo Routing + Excluded route: 6/6 in 3 browsers.
- Workspace: Prettier clean, `pnpm typecheck` 20/20, `pnpm lint` 11/11, `pnpm test` 20/20 tasks, 994 tests (runtime 216); client.js 4.85 KB gz (15 KB).
- **After M2.6-e (expected failure):** `loads.spec.ts` with `test.fail` for Firefox, run against the same build: 3 passed (Chromium and WebKit pass, Firefox fails as expected); CLI lint and typecheck clean. The full suite therefore reports 43 passed / 2 skipped.
- `e2e.yml` isn't run (no GitHub remote, D4): "done locally, CI pending remote".
- **Before commit (approval checks, 2026-12-04):** `subosito/flutter-action` pinned to `1a449444c387b1966244ae4d4f8c696479add0b2` (v2.23.0; `git ls-remote` shows the `v2` tag on the same commit). The Firefox `test.fail` in Loads moved after the functional checks (title within 60 s, "Demo: true"), so a functional failure in Firefox still fails; probed in Playwright 1.65.1 (failure before the marker → failed; after → expected failure; pass after → "Expected to fail, but passed"). Prettier clean, `pnpm typecheck` 20/20, `pnpm lint` 11/11, `pnpm test` 20/20 tasks, `pnpm build` 10/10.
- **Flutter E2E repeated, fresh build, Flutter 3.50.1 (`D:lutter-sdks.50.1`; `D:lutter` is 3.38.3 and the CLI refuses it, as designed):** 42 passed, 1 failed, 2 skipped. Loads in Firefox reported as the expected failure. **Firefox Timeout failed once**: the title wasn't visible within `play()`'s 15 s, i.e. a slow load before the timeout part; re-run on the same build Timeout, Storage and Two demos passed 3/3 each in Firefox (9/9). Treated as flaky (slow Firefox load), kept open.
- **First frame, Chromium, repeated:** median `app.started` / first frame **2.3 / 3.17 s** (full suite) and **2.3 / 3.55 s** (alone); breakdown fetch 122–134 · unzip + hash 883–936 · cache write 315–326 · app boot 440–466 ms, with single runs up to 5.0 s first frame. No product code changed since the 2.7 s run, so this is run-to-run variance on this machine: `app.started` meets 3 s, **the first frame does not reliably meet 3 s** and stays a performance gap (spec › Known limitations) for the size/first-frame optimisation task.

**Security:** see SECURITY change log (M2.6).

**Remaining issues / limitations:**

- **M2.6-e (decided: expected failure in Firefox):** Loads (5 s) fails in Firefox: the 13.9 MB file's load, unzip/hash and Cache Storage write in Firefox take most of the 7 s, before the app starts. This is the size gap (M2.1-h), not something in the fixture.
- **Flutter first frame in Chromium is 2.7–3.55 s across three runs** (goal 3 s); `app.started` 2.1–2.3 s. Performance gap, goal unchanged.
- Firefox Timeout failed once in the full suite (slow load over 15 s), passed 3/3 on re-run: flaky, watch in CI.
- Not tested in real Safari (D9): "WebKit" results are Playwright WebKit on Windows.
- `e2e.yml` hasn't run on GitHub (no remote, D4); the SHA-pinned `subosito/flutter-action` step is untested in CI.
- The fixture can't be built with Flutter 3.22 (8 shims need ≥ 3.41); 3.22 compatibility is covered by the M2.4/M2.5 probe builds, not by E2E.
- Not covered by the fixture: sign_in_with_apple, flutter_secure_storage, path_provider (no matching Expo-fixture button; their Dart tests and the M2.4 probe cover them).
- CI not run (no remote, D4). Real Safari untested (D9).

---

## M2.5: `client.js` Flutter touch conversion (2026-12-03)

**Status:** ☑ approved 2026-12-03 with M2.5-a. Committed on its own.

**Requirement:** ROADMAP M2.5, spec › Client script › 7. Touch emulation (Flutter apps), DECISIONS M2.1-f. Acceptance: drag on a Flutter list scrolls in 3 browsers; client.js still within 15 KB gz. `fixtures/flutter-basic` is M2.6, so a throwaway Flutter app with a 200-item `ListView` stood in for the list.

**Plan:** implement the conversion in `touch.ts` (Spike 2's harness wasn't kept, so written from the spec) → jsdom unit tests → a Playwright E2E in the runtime suite with a Flutter-framework demo that draws in a shadow root → real `tapframe build` of a probe app on Flutter 3.50.1 and 3.22.3, dragged in `tapframe preview` in 3 browsers.

**Files:**

- `packages/runtime/src/client/touch.ts`: `installTouch(win, 'drag-scroll' | 'pointer-touch')` (was a boolean); new `installPointerTouch`.
- `packages/runtime/src/client/install.ts`: Flutter manifests get `'pointer-touch'`.
- `packages/runtime/src/client/client.test.ts`: the "no drag-to-scroll for Flutter (M2.5)" placeholder replaced by 5 conversion tests.
- `packages/runtime/e2e/fixtures.ts` (new `flutter.tapframe` demo), `packages/runtime/e2e/flutter-touch.spec.ts` (new).
- Spec (client.js › Touch emulation), DECISIONS (M2.5-a), ROADMAP, SECURITY.

**Changes:**

- On fine pointers, for Flutter apps, window capture-phase listeners on `pointerdown/move/up/cancel` stop each mouse pointer event (`stopImmediatePropagation`) and dispatch a `PointerEvent` on `composedPath()[0]` with `pointerType: 'touch'`, `pointerId: 1`, `isPrimary: true`, same client/screen coordinates and modifier keys, `buttons` 1 / `pressure` 0.5 while pressed and 0 on up/cancel, `bubbles`, `composed`.
- Only a primary-button press converts; hover moves and other buttons are dropped; release outside the frame → `pointerup` on the next move; a new press while one is active → `pointercancel` first; touch and pen pass through (M2.5-a, proposed).
- The original event isn't `preventDefault`ed, so the finger dot (mouse events) keeps working; wheel scrolling untouched. React Native drag-to-scroll unchanged.

**Tests and results:**

- Unit (jsdom): `vitest run src/client` 53/53. New: press → touch events on the shadow-root target with the same coordinates; hover and right-button dropped; pen untouched; release-outside → `pointerup`, double down → `pointercancel`; no drag-to-scroll for Flutter. The first run caught a bug (a normal `pointerup` carried `buttons: 1`), fixed.
- Runtime E2E (Playwright 1.65.1, Windows): full suite 54/54 in Chromium, Firefox, WebKit, incl. the new `flutter-touch.spec.ts`: hover sends nothing; a drag reaches the app as `pointerdown` → ≥ 5 `pointermove` → `pointerup`, all `touch`/id 1/primary, target inside the shadow root, coordinates equal to the mouse's in the frame; a right-click sends nothing. (The new test first failed on its own expectation: the iframe's 2 px border; fixed in the test.)
- Size: `pnpm size` client.js **4.8 KB gz** (limit 15 KB); runtime.js + sw.js 20.81 KB (30 KB).
- **Real Flutter, acceptance:** probe app (200-item `ListView.builder`, offset and taps published on `window` via `dart:js_interop`) built with `tapframe build`, played in `tapframe preview` (player at its default scale, 359×763 frame), mouse drag of 40 % of the frame height, then one click:

  | Flutter          | Browser  | Scroll offset after drag | Taps after drag | Taps after click | Outside requests | Page errors |
  | ---------------- | -------- | ------------------------ | --------------- | ---------------- | ---------------- | ----------- |
  | 3.50.1 (13.8 MB) | Chromium | 0 → 315                  | 0               | 1                | 0                | 0           |
  | 3.50.1           | Firefox  | 0 → 578                  | 0               | 1                | 0                | 0           |
  | 3.50.1           | WebKit   | 0 → 1630                 | 0               | 1                | 0                | 0           |
  | 3.22.3 (7.4 MB)  | Chromium | 0 → 353                  | 0               | 1                | 0                | 0           |
  | 3.22.3           | Firefox  | 0 → 416                  | 0               | 1                | 0                | 0           |
  | 3.22.3           | WebKit   | 0 → 867                  | 0               | 1                | 0                | 0           |

  Offsets differ because Flutter adds a fling from the release velocity, which depends on event timing per browser. WebKit is Playwright's WebKit on Windows, not real Safari (D9).

- Workspace: Prettier clean, `pnpm typecheck` 20/20, `pnpm lint` 11/11, `pnpm test` 20/20 tasks, 993 tests (runtime 215).

**Security:** see SECURITY change log (M2.5). No new control or risk.

**Remaining issues / limitations:**

- M2.5-a (which events convert) approved 2026-12-03.
- Multi-touch gestures (pinch, two-finger) can't be made with one mouse; only one finger is emulated.
- Hover effects in Flutter apps don't show (by design: phones have no hover). Right-click does nothing in Flutter demos.
- The drag-scroll E2E against `fixtures/flutter-basic` is M2.6; the probe app above isn't kept in the repo.
- Real Safari/iOS untested (D9).

---

## M2.4: Dart shims (13 plugins) + `tapframe_flutter` (2026-11-28)

**Status:** ☑ approved 2026-12-01 with M2.4-c…g, after the user's two clarifications (M2.4-h `doctor` minimums, M2.4-i licences, below). Spec updated. Committed on its own.

**Requirement:** ROADMAP M2.4: `dart/tapframe_shims` (13 plugins) + `dart/tapframe_flutter`. Acceptance: each shim compiles against its major version's public API used in the fixture; `dart analyze` clean; Dart tests where feasible. `fixtures/flutter-basic` is M2.6, so a probe app using all 13 plugins stood in for "the fixture".

**User decisions during the task:** current pub.dev majors (M2.4-a); vendor each plugin's Dart API plus a Tapframe platform implementation (M2.4-b).

**Plan:** read each plugin's current release and platform interface (archives from pub.dev into the session scratchpad, read only) → shared Dart bridge → vendoring tool with pinned hashes → one Tapframe platform class per plugin, registered as the shim's web plugin → VM tests through the vendored public API → registry, CLI assets, build step 1 Flutter/Dart check → real `tapframe build` of a probe app on 3.50.1 (13 plugins) and 3.22.3 (the 5 that support it), played in 3 browsers.

**Files:**

- `dart/tapframe_shims/_bridge/` (new): the bridge source (`bridge.dart`, `host_web.dart` via `dart:js_interop`, `host_stub.dart` for the VM, `testing.dart`), 6 tests.
- `dart/tapframe_shims/<plugin>/v<major>/` × 13 (new): `pubspec.yaml` (name = plugin, web `pluginClass` only), vendored `lib/` files, `lib/src/tapframe/<plugin>_tapframe.dart` (the platform implementation), `lib/src/tapframe/bridge/` (copy), `test/`, `LICENSE` (upstream licences only; both sources' in one file for two-source shims, M2.4-i), `AUTHORS` where the release has one, `NOTICE.md` (generated), `analysis_options.yaml` for google_sign_in and sign_in_with_apple.
- `dart/tapframe_flutter/` (replaces the placeholder): `Tapframe.isDemo`, 1 test.
- `dart/tool/` (new): `vendor.json` + `vendor.mjs` (download the pinned release, check SHA-256, copy, apply listed edits, write LICENSE/AUTHORS/NOTICE), `sync-bridge.mjs`, `check.mjs` (pub get, analyze, test per package for one SDK; skips shims whose Flutter/Dart minimum is higher).
- `packages/adapter-flutter`: `registry.ts` (current majors), `build.ts` (`shimFloors`, `copyShims` checks the toolchain), `index.ts`, `build.test.ts` (+2), `shims.test.ts` (new, 54 checks), `adapter.test.ts` (registry majors).
- `packages/cli`: `tsup.config.ts` (copies the shims to `assets/dart-shims/` without tests and tool output), `turbo.json` (build inputs include `dart/tapframe_shims/**`).
- Root: `package.json` (`dart:check`, `dart:sync`, `dart:vendor`), `.gitignore` and `.prettierignore` (Dart tool output, generated NOTICE.md).

**Changes:**

- **Shim design (M2.4-b):** each shim is the plugin's own public Dart API, vendored unchanged from the exact pub.dev release (8 small listed edits in 6 shims, each with its reason in NOTICE.md), plus a Tapframe implementation of the plugin's `*Platform` interface. The shim declares only a web plugin; Flutter's web registrant calls its `registerWith([Object? registrar])` before the app's `main`. No shim depends on a `*_web` / `*_for_web` package (it would register after the shim and win); geolocator's `WebSettings` and flutter_local_notifications' web types are vendored instead, and the notifications shim's class carries the `WebFlutterLocalNotificationsPlugin` name the plugin calls on the web. in_app_purchase's `defaultTargetPlatform` store registration is removed (a phone browser would otherwise install the native store).
- **Bridge:** same rules as `packages/bridge-client` (never throws, replies matched by the client script, 60 s timeout values, options merged by shim id, seeds from `__tapframe_boot.storage`, `[tapframe] <module>.<fn>` logged once). Each shim carries an identical copy (build step 1 copies one folder).
- **Behaviour per plugin:** see DECISIONS M2.4-d and the limitations below.
- **Flutter/Dart minimums (M2.4-c):** a shim keeps its release's minimum unless it resolves, analyzes clean and passes its tests on 3.22.3; then it allows Flutter 3.22 / Dart 3.4. Build step 1 now stops with exit 4 when a shim needs a newer Flutter or Dart than the build's, naming each plugin and the version needed.

**Tests and results:**

- `pnpm dart:check D:\flutter-sdks\3.50.1` (Flutter 3.50.1, Dart 3.14.0): all 15 packages pub get ok, analyze clean, tests pass: bridge 6, tapframe_flutter 1, flutter_local_notifications 5, flutter_secure_storage 3, geolocator 4, google_sign_in 4, image_picker 5, in_app_purchase 4, local_auth 3, path_provider 2, sensors_plus 3, shared_preferences 4, share_plus 3, sign_in_with_apple 3, vibration 2 (52 shim tests).
- `pnpm dart:check D:\flutter-sdks\3.22.3` (Dart 3.4.4): bridge, tapframe_flutter and the 5 shims that support it (in_app_purchase, path_provider, sensors_plus, shared_preferences, vibration) pub get ok, analyze clean, tests pass; the other 8 skipped by their minimum.
- Workspace: Prettier clean, `pnpm typecheck` 20/20, `pnpm lint` 11/11, `pnpm test` 20/20 tasks, 976 tests (adapter-flutter 117: 54 new shim-consistency checks, 2 new build tests).
- **Real build, Flutter 3.50.1:** a probe app depending on all 13 real plugins (current versions; it analyzes against the real packages) built with `tapframe build`: the generated web registrant registers only the Tapframe classes for the 13 (plus `device_info_plus`'s own web plugin, a transitive dependency for another interface). 13.9 MB. Played with `tapframe preview --file` and a Playwright harness that records the bridge messages and clicks the player's sheets, in Chromium, Firefox and WebKit (Playwright on Windows; not real Safari, D9): every call returned the demo value (seeded prefs and secure storage, demo paths, Paris from options.coords, accelerometer 9.81, Google and Apple demo user, sample photo readable as bytes, product from options, purchased / shared / authenticated after the clicks); bridge messages `location.icon` on/off, `haptics.impact` heavy, `notification.show` now and after 2 s, `camera.capture`, `purchase.sheet`, `share.open`, `biometric.prompt`; only the runtime's `sw.js` registered; no page errors; **no outgoing requests**. Identical in all 3 browsers.
- **Real build, Flutter 3.22.3:** a probe with the 5 supported plugins at the versions a 3.22 app locks (shared_preferences 2.3.3, in_app_purchase 3.2.0, path_provider 2.1.5, sensors_plus 7.1.1, vibration 3.1.8) built and played the same in 3 browsers. The same app plus `image_picker: ^1.1.2` stops with exit 4: "A Dart shim needs a newer Flutter than 3.22.3 (Dart 3.4.4). image_picker 1.x: the shim needs Flutter 3.41.0 (Dart 3.11.0) or newer", no build folder left.
- A real build caught one bug, fixed before the runs above: the CLI asset copy dropped every folder named `test`, including flutter_secure_storage's vendored `lib/test/`; only the shim's top-level `test/` is skipped now.

**Clarifications before commit (2026-12-01, user's review):**

1. **`doctor` shows each shim's minimum Flutter (M2.4-h).** `registry.ts` records per major the shim's Dart floor and the first Flutter meeting both its `flutter` and `sdk` floors (geolocator 3.24 and flutter_secure_storage 3.32, though their pubspecs say Flutter 2.8 / 3.19). Scan gives a shimmed plugin the note `shim needs Flutter X (Dart Y) or newer`, and `doctor` prints notes on shimmed lines. `doctor` stays scan-only (no Flutter command); build step 1 keeps the installed-SDK check, and its exit-4 hint now names the registry's Flutter (it said "Flutter 3.19.0 or newer" for flutter_secure_storage on 3.22, wrong advice). Files: `registry.ts` (`requires`, `requirementNote`), `scan.ts`, `build.ts` (`higher`), `index.ts`, `packages/cli/src/commands/doctor.ts`; tests: `shims.test.ts` (+13: registry minimum = each shim pubspec, via a Dart → first-Flutter table), `adapter.test.ts` (scan note, registry shape), `build.test.ts` (geolocator hint names 3.24), `cli.test.ts` (Flutter doctor line).
2. **Upstream licences and notices (M2.4-i).** Audit: all 15 archives re-downloaded and matched their SHA-256; licences BSD-3 (10), MIT (3), BSD-2 (vibration), and image_picker's LICENSE also carries an Apache-2.0 notice (Paul Burke); re-vendoring from them left every copied Dart file and single-source LICENSE byte-identical, and no listed edit touches a copyright header (vibration's upstream files use CRLF; `.gitattributes` stores them with LF, text unchanged). Two gaps found and fixed in `vendor.mjs`: (a) `flutter build` puts only a package's `NOTICES` or `LICENSE` into the demo's `assets/NOTICES` (read in flutter_tools' `license_collector.dart`, 3.22.3 and 3.50.1), so the separate `LICENSE.geolocator_web` / `LICENSE.flutter_local_notifications_web` never reached visitors; two-source shims now have one `LICENSE` with each text under its package name, split by 80 hyphens (Flutter's format); (b) six Flutter-team releases ship `AUTHORS` (who "The Flutter Authors" are), now copied. NOTICE.md says `LICENSE` covers only the copied files and Tapframe's licensing is separate. Verified in a real `tapframe build` of the 13-plugin probe on 3.50.1: `assets/NOTICES` lists all 15 upstream packages (the two `_web` entries come from the shims' LICENSE; no `_web` package resolved) and the `.tapframe` file contains `app/assets/NOTICES`; the CLI's `assets/dart-shims/` carries LICENSE, AUTHORS and NOTICE.md.
3. **Spec and docs.** Spec: repo layout (`dart/tool/`), packages table and Release › pub.dev (shims ship in the CLI only; plugin-named packages can't be published under those names, open for the release phase), `doctor` row, Flutter scan rule 1, build step 1 (exit 4), Shims table (webcam Expo only, Flutter product fields), Flutter plugin map (current majors, vendored release, minimum, API), new "Flutter shims" section (design, option formats, per-plugin limitations, licences, checks), Known limitations (3.22). DECISIONS: M2.4-c…g approved, M2.4-h/i and the approval row added; M1.13-c…f marked approved (approved with M1.13 a…g); the malformed M1.13-g row fixed. `dart/tool/*.mjs` now declare their Node globals (`/* global … */`, as other repo scripts do) so the pre-commit ESLint passes.
4. **Checks after the clarifications:** Prettier clean; `pnpm typecheck` 20/20; `pnpm lint` 11/11 and `eslint dart/tool` clean; `turbo run test --force` 20/20 tasks, 989 tests (adapter-flutter 130, tapframe 75). Dart sources are unchanged (byte-identical), so `pnpm dart:check` results above still apply; not re-run.

**Security:** see SECURITY change log (M2.4).

**Plugin-specific limitations (approved; also in the spec › Flutter shims):**

| Plugin (major)                   | Needs                    | Limitations                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| image_picker (1)                 | Flutter 3.41 / Dart 3.11 | Sample photo only (`options.photo` or the runtime's); `webcam: true` isn't supported for Flutter; max size and quality ignored; multi-pick returns one photo; video picks return nothing                                                                                                                                                        |
| shared_preferences (2)           | Flutter 3.22             | Seeds are strings: JSON numbers, booleans and string lists become typed values, everything else stays text (`getDouble` on a whole-number seed such as `"2"` fails, as it is an int); legacy seeds use the default `flutter.` prefix, so an app that calls `setPrefix` doesn't see them                                                         |
| flutter_secure_storage (11)      | Flutter 3.32 / Dart 3.8  | Platform options ignored; `isCupertinoProtectedDataAvailable` returns null                                                                                                                                                                                                                                                                      |
| path_provider (2)                | Flutter 3.22             | Paths only: dart:io file operations on them still throw on the web; external storage and downloads return null                                                                                                                                                                                                                                  |
| flutter_local_notifications (23) | Flutter 3.44 / Dart 3.12 | Banner shows title and body only (icons, images, actions ignored); `matchDateTimeComponents` repeats fire once; periodic ones only while the demo runs; tapping the banner doesn't call `onDidReceiveNotificationResponse`; schedules more than 24.8 days ahead never fire; Android/iOS-specific implementations resolve to null, as on the web |
| geolocator (14)                  | Flutter 3.24 / Dart 3.5  | One fixed position (`options.coords`); streams emit once; settings ignored                                                                                                                                                                                                                                                                      |
| in_app_purchase (3)              | Flutter 3.22             | Products from `options.products` only; restore re-sends this session's non-consumables; no Android/StoreKit platform addition; country US                                                                                                                                                                                                       |
| google_sign_in (7)               | Flutter 3.29 / Dart 3.7  | No account picker: `authenticate` signs in the demo user at once; lightweight sign-in finds the user only after that; a `photoUrl` option would make the avatar widget load that image                                                                                                                                                          |
| sign_in_with_apple (8)           | Flutter 3.44 / Dart 3.12 | No dialog; `getKeychainCredential` returns a demo credential instead of throwing                                                                                                                                                                                                                                                                |
| share_plus (13)                  | Flutter 3.38 / Dart 3.10 | Files aren't passed to the sheet (text, title and link only)                                                                                                                                                                                                                                                                                    |
| local_auth (3)                   | Flutter 3.38 / Dart 3.10 | A cancelled prompt returns false instead of throwing `LocalAuthException`; options ignored                                                                                                                                                                                                                                                      |
| sensors_plus (7)                 | Flutter 3.19 / Dart 3.3  | Fixed readings at 10 Hz, whatever `samplingPeriod` asks                                                                                                                                                                                                                                                                                         |
| vibration (3)                    | Flutter 3.22             | Patterns and presets are one impact (strength from the highest amplitude); `cancel` does nothing                                                                                                                                                                                                                                                |

**Remaining issues:** On Flutter 3.22, 8 of the 13 shims can't be used (their current release needs a newer Flutter/Dart); a 3.22 app with one of them stops with exit 4 (accepted by the user; older plugin versions are out of scope for M2.4). `doctor` shows each shim's minimum but doesn't check the installed SDK (by design). Updating a shim means re-vendoring with `pnpm dart:vendor` and re-checking. `pnpm dart:check` needs Flutter SDKs and isn't part of `pnpm test` or CI. Tapframe's own Dart files have no licence statement yet (the repo has no LICENSE); NOTICE.md keeps them separate from the upstream licences. The shims can't be published to pub.dev under the plugins' names (release phase). google_sign_in and sign_in_with_apple ignore `deprecated_member_use` in analysis (upstream imports material.dart, deprecated from Flutter 3.47). No webcam for Flutter (accepted).

**Approval:** ☑ approved by the user 2026-12-01 (M2.4-c…g, with M2.4-h and M2.4-i applied before commit).

---

## M2.3: `adapter-flutter` build + CLI wiring (2026-11-28)

**Status:** ☑ approved 2026-11-28 with M2.3-b…f and M2.3-a as clarified by the user (essential flags stop the build). Committed on its own.

**Requirement:** spec › Flutter adapter › build steps 1–8 (shim copy, override merge, Roboto below 3.47, pub get, flag probing, service worker removal, status bar), with DECISIONS M2.1-b…e. Acceptance (ROADMAP): unit tests for override merge (an existing override wins), Roboto only below 3.47 and only without a declared `Roboto` family, flag drop with a warning, service worker registration removed; a real build produces a valid file.

**Plan:** `build.ts` in adapter-flutter (pure helpers + `build()` with an injectable runner) → scan reports an app-overridden plugin as not shimmed → CLI: adapters asked in order (Expo, then Flutter) for `build`, `doctor`, `init`; ship the font files and a `dart-shims/` folder → unit tests → real builds through `buildProject` on both SDKs → play them with the Spike 2 harness.

**Files:** `packages/adapter-flutter/src/build.ts` (new), `build.test.ts` (new, 27 tests), `fixtures/build-web-help-3.22.3.txt` and `-3.50.1.txt` (real `flutter build web -h` output), `scan.ts` (`scanProject` with versions, `userOverrides`, own-override note), `run.ts` (streamed lines, per-call timeout), `index.ts` (`createFlutterAdapter`, exports); `packages/cli/src/commands/build.ts` (`flutterBuildAdapter`, `defaultBuildAdapters`, `detectFramework`, Flutter workspace without `node_modules` link), `commands/doctor.ts` (any adapter), `commands/preview.ts`, `cli.ts` (Flutter detector for `init`), `assets.ts` (`DART_SHIMS_DIR`, `FLUTTER_FONTS_DIR`), `tsup.config.ts` (copies the font folder to `assets/flutter-fonts/`), `index.ts`, `package.json` (+ `@tapframe/adapter-flutter`), `build.test.ts`, `cli.test.ts`; `pnpm-lock.yaml` (workspace link only).

**Changes:**

- Steps 1–3 (`prepareWorkspace`): each shimmed plugin's `assets/dart-shims/<plugin>/v<major>/` is copied to `.tapframe/shims/<plugin>/`; a missing shim folder stops the build (exit 3) before flutter runs. Overrides are merged into `dependency_overrides` (the app's own entries win); they go to `pubspec_overrides.yaml` when that file has its own section (M2.3-c). Relative `path:` dependencies that leave the project are made absolute in the copy (M2.3-d). Below 3.47, without a declared `Roboto` family, the font is copied to `tapframe_fonts/` and declared, merged into `flutter.fonts`. YAML is edited with the failsafe schema, so untouched values and comments stay as written.
- Step 4: `flutter pub get` in the workspace (failure → exit 5 with its last lines).
- Step 5: flags come from `flutter build web -h`, checked right after the version and before scan, shims, `pub get` or the build (M2.3-a as clarified). **Essential** flags (`--release`, `--base-href /app/`, `--dart-define=TAPFRAME=true`, `--no-web-resources-cdn`, `--wasm` when configured): a version without one stops the build with exit 4, naming each flag and why it's needed; nothing is built without them. **Optional** (`--no-wasm-dry-run`): added only when listed (M2.1-e), no warning. `--web-renderer` is never passed. 20-minute timeout; output lines go to `--verbose`. No `index.html` → exit 5. (First version, replaced after review: any missing flag was dropped with a warning.)
- Step 6: `flutter_service_worker.js` deleted; `serviceWorkerSettings: {…}` removed from the loader call in `flutter_bootstrap.js` or an inline loader in `index.html` (3.50.1's trailing comment handled; flutter.js's own `load({serviceWorkerSettings:e…})` parameter list left alone). Warning when no `_flutter.loader.load(` call is found, the old `loadEntrypoint` call is used, or settings remain (passed as a variable).
- Roboto's `LICENSE.txt` and `NOTICE.md` are copied next to the bundled font in `build/web/assets/tapframe_fonts/` (M2.3-e).
- Steps 7–8: returns `{ webDir: build/web, statusBar: #ffffff / dark-content }`; the CLI applies `statusBar` from the config over it.
- scan (M2.3-b): a registry plugin the app overrides itself (`pubspec.yaml` or `pubspec_overrides.yaml`) is checked with rules 3–5 instead of the registry, with the note "Your dependency_overrides entry is used, so tapframe doesn't shim it.", so doctor and the manifest match what is built.
- CLI (M2.3-f): `build`, `doctor` and `preview` ask Expo, then Flutter; `init` detects Flutter. "No project" message now names Flutter and `pubspec.yaml`.

**Tests and results:**

- Unit: adapter-flutter 61/61 (29 new: override merge incl. existing override wins, empty and invalid sections, own-override scan; outside paths; Roboto version gate, merge, empty `flutter:`, app's own Roboto; flags on both real help outputs, a missing essential flag → exit 4 with the reason before `pub get` or the build run, `--wasm` essential only when configured, optional flag left out silently, no list; service worker on both SDKs' bootstrap, inline loader, three warning cases; full `build()` with a fake flutter on 3.22.3 and 3.50.1, own Roboto, `pubspec_overrides.yaml`, missing shim → exit 3 before flutter runs, build failure → exit 5). CLI 75/75 (4 new: Flutter build through the adapter list, no `node_modules` link, Flutter toolchain exit 4, Flutter doctor on a real layout, `init` detects Flutter).
- Workspace (2026-11-28): `pnpm typecheck` 20/20, `pnpm lint` clean, Prettier clean, `pnpm test` 20/20 tasks, 918 tests; after the M2.3-a clarification (final run before the commit): Prettier, typecheck, lint clean, 20/20 tasks, 920 tests.
- Real builds (PATH at `D:\flutter-sdks\<v>\bin`, `D:\flutter` not used): CLI `buildProject` with the Flutter adapter on a copy of the Spike 2 app (no `.dart_tool`, so scan used the temp-copy `pub get`) and the Spike 2 `image_picker` stand-in placed as a test shim at `dart-shims/image_picker/v1` (the real shims are M2.4). 3.22.3: 229 s, 7.5 MB, Roboto + licence files bundled. 3.50.1: 258 s, 13.8 MB (size warning, M2.1-h), no Roboto added, `--no-wasm-dry-run` passed. Both: manifest `framework: flutter`, `shims.image_picker = camera`, `<base href="/app/">`, client scripts, no `flutter_service_worker.js`, no `serviceWorkerSettings`; project left with only `dist/` and an empty `.tapframe/` (as Expo); no local folder names in any packed file.
- Re-run after the M2.3-a clarification (2026-11-28, both SDKs): same results (essential flags all present, no exit 4); the project was **unchanged**: SHA-256 of all 11 project files identical before and after, only `dist/` and the empty `.tapframe/` added. Build times 109 s (3.22.3) and 86 s (3.50.1) with warm caches, against 229 s / 258 s cold, so build time stays a recorded optimisation item.
- Played with `tapframe preview --file` and the Spike 2 harness, Chromium, Firefox, WebKit (Playwright on Windows; not real Safari, D9), both versions: app ready, `TAPFRAME` define seen, picker returns the stand-in's photo (override + shim copy work), only the runtime's `sw.js` registered, Flutter's worker never fetched, touch drag scrolls (mouse needs M2.5), no errors, **no outgoing requests**. Chromium first load, median of 5: 3.22.3 first frame 2.0 s (`app.started` 1.4 s); 3.50.1 first frame 2.7 s (`app.started` 2.1 s). The 3.50.1 figure is lower than Spike 2's 4.1 s; one set of runs on this machine, so the M2.1-g gap stays open until measured again with `fixtures/flutter-basic` (M2.6).

**Security:** see SECURITY change log (M2.3).

**Remaining issues (kept for later):** **Performance:** build time ~4 min for the small Spike 2 app (see below) and the open 3.50.1 first-frame gap (M2.1-g) are recorded in the spec’s Known limitations for a later optimisation task. **Real-project compatibility:** verified on the Spike 2 app only; listed in the spec’s Known limitations, checked with D7’s app (M3.7). Until M2.4 ships the Dart shims, a Flutter app using any of the 13 registry plugins stops at step 1 (exit 3, names the plugin). Builds are slow (~4 min here: scan's temp-copy `pub get`, the workspace `pub get`, the release build); the temp-copy `pub get` runs twice per build (CLI scan + adapter scan), as Expo's scan does. `pubspec_overrides.yaml` precedence follows pub's documented behaviour; only unit-tested. Path dependencies inside the project but in an excluded top-level folder (`build`, `android`, …) aren't copied. Spec text for M2.3-a…f applied after approval.

**Approval:** approved by the user 2026-11-28: implementation and M2.3-b…f as proposed, M2.3-a with the essential-flag clarification (implemented, tested and in the spec before the commit).

---

## M2.2: `adapter-flutter` detect, toolchain, app info, scan (2026-11-27 – 2026-11-28)

**Status:** ☑ approved 2026-11-28 with M2.2-a…c. Committed on its own.

**Requirement:** spec › Flutter adapter › detect, checkToolchain, readAppInfo, scan. Acceptance (ROADMAP): tests on fake `pubspec.yaml` / `pubspec.lock` / `package_config.json`, one per scan rule, plus the version-mismatch note text.

**Files (new or changed):** `packages/adapter-flutter/package.json` (build/test scripts, exports, deps `@tapframe/core`, `@tapframe/schema`, `execa@9.6.1`, `yaml@2.9.1`), `vitest.config.ts`, `src/run.ts` (injectable runner, 300 s timeout), `src/pubspec.ts` (YAML reading, failsafe schema), `src/detect.ts`, `src/versions.ts` (version parser, pub caret "major"), `src/toolchain.ts` (`flutter --version --machine`, minimum 3.22), `src/app-info.ts` (name/version from pubspec, id from Gradle `applicationId`), `src/registry.ts` (13 plugins), `src/scan.ts` (rules 1–5, temp-copy `pub get`), `src/index.ts` (`flutterAdapter` without `build`), `src/adapter.test.ts`; `pnpm-lock.yaml` (links only, no new packages).

**Tests and results:**

- Unit tests: 32/32 pass (`pnpm --filter @tapframe/adapter-flutter exec vitest run`): detect (block and flow style, dev-only and non-SDK flutter, invalid YAML); checkToolchain (real 3.22.3 and 3.50.1 output, < 3.22 message, pre-releases, banner before the JSON, spec "not found" text, broken SDK); readAppInfo (Gradle Kotlin/Groovy, comments, computed ids, version kept as text); scan rules 1–5 each, the exact note `tapframe supports image_picker 1.x; you have 0.8.x`, SDK packages ignored, dev_dependencies not scanned, relative and `file:` rootUris, version without a lock, missing package, no `pub get` for SDK-only apps, temp-copy `pub get` (project untouched, copy deleted, path deps absolute, `flutter:` dropped), `pub get` failure; versions.
- Smoke test on the real SDKs (PATH pointed at `D:\flutter-sdks\3.22.3\bin` and `\3.50.1\bin`; `D:\flutter` not used): execa finds `flutter.bat`; checkToolchain ok on both; the spike app is detected, its app info read, `image_picker` (path override) reported `shimmed`; a real `flutter pub get` temp copy for a project without `.dart_tool` gave the same result (~13 s) and left the project unchanged.
- Prettier run on the package.

- Workspace checks (2026-11-28): `pnpm typecheck` 19/19 tasks ok; `pnpm lint` no issues; `pnpm test` 19/19 tasks, 887 tests pass (adapter-flutter 32).

**Security:** see SECURITY change log (M2.2): pub get only in an OS temp copy of the pubspec files, project never written, copy deleted; YAML failsafe schema; Gradle files read as text. No runtime or player change.

**Not in M2.2:** wiring the Flutter adapter into the CLI (`doctor`, `build`): M2.3.

**Open points:** `shims.<pkg>.mode: "noop"` doesn't apply to Flutter (no generic Dart no-op); scan ignores it without telling the user. Pub workspaces (`resolution: workspace`) aren't supported: `pub get` in the temp copy fails with pub's own message. Flutter commands run without `--suppress-analytics` (the spec's command as written); possible follow-up proposal.

**Approval:** approved by the user 2026-11-28 with M2.2-a…c. M2.1-e (both flag rules) approved at the same time and applied to the spec; M2.3 is unblocked.

---

## M2.1: Spike 2, Flutter release web build (2026-11-27)

**Status:** ☑ approved 2026-11-27 (M2.1-a…d, f, g, h); M2.1-e (two flag rules) approved 2026-11-28.

**Requirement:** Spec › Spikes › Spike 2 on the minimum candidate (Flutter 3.22, latest patch 3.22.3) and the current stable (3.50.1, released 2026-11-20). Acceptance: results in the spec, minimum Flutter version decided.

**Plan:** install both SDKs side by side → throwaway spike app → per SDK: spec build command, service worker removal, platform override, `image_picker` override → pack with `@tapframe/core`, play in `tapframe preview` → Playwright in 3 browsers (render, `--dart-define`, picker stand-in, registered workers, outgoing requests, mouse vs re-dispatched touch drag, screenshot) → first load (Chromium, 5 runs) → results into the spec.

**Files affected:** spec › Flutter adapter (checkToolchain, build steps 3, 5, 6, Known risks, new Known limitations), client.js (touch target), First-load measurement (Flutter metric), Spike 2 › Result (table, findings, final checks, renderer and flag checks); DECISIONS M2.1-a…h + M2.1 approval; new `packages/adapter-flutter/assets/fonts/` (`Roboto-Regular.ttf`, `LICENSE.txt`, `NOTICE.md`); `.gitattributes` (`*.ttf binary`); this file, ROADMAP, SECURITY. Spike code outside the repo (session scratchpad `spike2/`: `src/lib/main.dart`, `src/lib/tapframe_main.dart`, `stub_image_picker/`, `pack.mjs`, `run.mjs`, `bare.mjs`).

**Setup:** official SDK zips (SHA-256 matched Flutter's release manifest) in `D:\flutter-sdks\3.22.3` and `D:\flutter-sdks\3.50.1`; both extracted trees were verified file by file against the zips' CRC-32 (10,732 and 19,010 files, 0 missing, 0 different) and the zips deleted. `D:\flutter` (3.38.3) and PATH untouched; all Flutter commands ran with `--suppress-analytics`. Free space on D: after setup ~3.5 GB.

**Results (details in the spec):**

- Build command, `--no-web-resources-cdn` (CanvasKit local), `--dart-define`, `image_picker` override, service worker removal: ✔ on both.
- **Platform override entrypoint (step 3): ✘ on both**: the app never starts in a release build (3.50.1 says "Cannot modify debugDefaultTargetPlatformOverride in non-debug builds"). Builds with the app's own `main.dart` work. → M2.1-b.
- **3.22.3 renders no text in the runtime**: Roboto is fetched from `fonts.gstatic.com` and blocked by the runtime CSP (`connect-src 'self'`). Declaring a `Roboto` family with the bundled TTF fixes it (no outgoing requests, text visible, 3 browsers). Flutter bundles Roboto itself from 3.47.0 (commit `a12f3611cac`, 2026-05-04). → M2.1-c.
- Touch re-dispatch scrolls a Flutter list in Chromium, Firefox and WebKit on both versions; plain mouse drag doesn't.
- First load (Chromium, median of 5, click → `app.started` / first frame): 3.22.3 + Roboto 2.0 s / 2.8 s; 3.50.1 2.6 s / 4.0 s. → M2.1-g.
- Size: 3.22.3 7.8 MB `.tapframe` (23 MB unpacked); 3.50.1 14.5 MB (42 MB; pack warns > 10 MB). → M2.1-h.

**Spike harness issue found and fixed:** Dart 3.4 rejects `.toJS` on a function returning `Future`; the spike's JS hook was changed to return `void`. Relevant to the Dart shims (M2.4): write against Dart 3.4.

**Tests performed:** builds on both SDKs (with and without the override entrypoint, with and without a declared Roboto family); bare static serving (no runtime) with gstatic reachable and blocked; runtime runs in 3 browsers for 3.22.3, 3.22.3 + Roboto, 3.50.1; screenshots checked by eye.

**Changes after the user's review (2026-11-27):**

- Spec updated with the approved decisions: minimum 3.22 confirmed; build step 3 is now the Roboto fallback (Flutter < 3.47, only when the app declares no `Roboto` family) and the platform override is dropped; step 5 builds the app's own entrypoint (no `-t`); step 6 names exactly what is removed; client.js re-dispatches on `composedPath()[0]`; First-load measurement uses Flutter's first visible frame for Flutter, with `app.started` reported separately and the 3 s goal unchanged; Known limitations list non-Latin/emoji fonts, the 14.5 MB size, the 3.50.1 first-frame gap and the Android renderer issue.
- Roboto font committed with its licence: Roboto 2.137 from the Flutter 3.50.1 SDK (byte-identical to the spike's copy, SHA-256 `79e85140…5816d95`; its name table states "Copyright 2011 Google Inc." and Apache-2.0), `LICENSE.txt` (Apache-2.0 terms) and `NOTICE.md` (copyright, licence, trademark, source, hash, limitation). Not wired into any build yet (M2.3).
- Fixed this entry's SDK paths, which had been saved with control characters instead of backslashes.

**Final checks (2026-11-27):** the same harness against the same packed builds in `tapframe preview`. 3.22.3 + Roboto and 3.50.1: render, `TAPFRAME=true`, picker stand-in, only the runtime's `sw.js`, no request outside localhost, touch drag scrolls and mouse drag doesn't, in Chromium, Firefox and WebKit. First load (Chromium, median of 5, click → `app.started` / first frame): 3.22.3 + Roboto 1.6 s / 2.2 s; 3.50.1 2.6 s / 4.1 s.

**Flag-rule checks for M2.1-e (2026-11-27):** the `flutter build web -h` output of 3.22.3 shows `--web-renderer` defaults to `auto` = "HTML renderer on mobile devices, CanvasKit on desktop". With the build served at `/app/` and all non-local requests blocked: 3.22.3 default build → HTML renderer on the Pixel 7 profile (renders, system font); 3.22.3 with `--web-renderer canvaskit` → CanvasKit fetched from `www.gstatic.com`, app never starts (Chromium, Firefox, desktop and Pixel 7); 3.50.1 with `--no-wasm-dry-run` → works, CanvasKit local everywhere, dry-run message gone, no speed-up seen (166 s vs 81 s, one run each). Results in the spec and DECISIONS M2.1-e.

**Remaining issues:** M2.1-e approved 2026-11-28. Performance gap: 3.50.1 first frame ~4 s against the 3 s goal (later optimisation task, needs approval). Size: 14.5 MB for 3.50.1 (later optimisation task, needs approval). Not tested: real Safari/iOS and real Android phones (D9), `--wasm`, non-Latin text and emoji, the touch conversion under the HTML renderer, Flutter 3.47–3.49 without the bundled font, the user's Flutter app (D7). D: has ~3.9 GB free.

**Approval:** approved by the user 2026-11-27 with M2.1-a…d, f, g, h; M2.1-e approved 2026-11-28.

---

## M1.14: MommyColor check (2026-11-27)

**Status:** ⏸ deferred by the user 2026-11-27 ("currently we don't have to test the app MommyColor, jump to next phase"). Not started; D6 (MommyColor path) still open. MommyColor is still part of M3.7 (Phase 1 final acceptance). Logged in DECISIONS (M1.14 deferred). Next: Milestone 2, M2.1.

---

## M1.13: Expo E2E suite + `e2e.yml` + visual tests (2026-11-26 – 27)

**Status:** ☑ done, approved by the user 2026-11-27 with M1.13-a…g. Committed on its own.

**Requirement:** ROADMAP M1.13: Expo E2E suite + `e2e.yml` (Chromium, Firefox, WebKit) + visual tests of the chrome. Acceptance: all applicable spec E2E scenarios pass in 3 browsers; first-load measured per spec (5 runs, median + per-phase breakdown) for `expo-basic`; median > 3 s → report and stop. User (M1.12 approval): browser interaction tests must be in the committed automated suite; address fixture dependency caching in CI.

**Applicable scenarios (12):** Loads, Haptics, Notification, Share (now "sheet closes + `Share: closed`", M1.12-b), Purchase, Camera, Storage, Network replay, Routing, Excluded route, Timeout, Two demos. Not applicable: Mobile mode (M3.1, DECISIONS M1.5 scope), Drag scroll (Flutter).

**Done so far (uncommitted):**

- `apps/playground/index.html`: spec test hooks: `?count=N` (more players, ids `p0`, `p1`…), `?sessionMs=` (sets `__testSessionMs`), every player event logged in `window.__events` with `performance.now()`. Default behaviour unchanged (the player id changed from `player` to `p0`; nothing referenced it).
- `packages/cli/e2e/preview/`: the M1.11 preview E2E moved here (`preview.spec.ts`, `make-demo.mjs`); `playwright.config.ts` now points at it.
- `packages/cli/e2e/expo/`: `serve-fixture.mjs` (builds `fixtures/expo-basic` with the CLI into `e2e/.out/expo/`, then `tapframe preview --no-open --file`; `TAPFRAME_FIXTURE_FILE=<path>` skips the build), `expo.spec.ts` (the 12 scenarios), `first-load.spec.ts` (Chromium only, 5 fresh contexts, play click → first `screen` event, breakdown from resource timing / `__tapframe_boot.timings` / `app.started.appBootMs`, writes `first-load.json`, fails over 3 s).
- `packages/cli/playwright.expo.config.ts` (webServer timeout 15 min for the fixture build, viewport 1280×1100), `package.json` script `e2e:expo`, `tsconfig.json` includes it; the two spec files carry `/// <reference lib="dom" />` (the CLI tsconfig has no DOM lib).
- typecheck and lint of `packages/cli` clean.

**First run of the Expo suite (3 browsers, real fixture build):** 34 passed, 3 failed, 2 skipped (first-load in Firefox/WebKit, by design).

- **First load (Chromium, 5 runs): median 603 ms** (runs 656 / 421 / 552 / 603 / 1252 ms); median breakdown: file fetch 8 ms, unzip + hash 91 ms, worker cache write 54 ms, app boot 239 ms. Well under the 3 s goal.
- **Failed (browser not yet identified):** Storage (`start` event count after Restart didn't reach 2 in time), Loads (fixture title not visible within 5 s; likely a cold first load in Firefox or WebKit), Haptics (`.stage` `shaking` class not seen; possibly removed before the check).
- The rerun to see which browser each failure was in was stopped by the user.

**Second run (2026-11-27, same built file):** 35 passed, 2 failed, 2 skipped. Storage and Haptics passed; **Loads failed in Firefox and WebKit** (it is the first test of each browser).

- **Haptics flake, fixed (test only):** the player keeps `shaking` on the stage for 200 ms (`SHAKE_MS`), shorter than `toHaveClass` polling can rely on. The test now records the class with a MutationObserver attached before the tap.
- **Storage flake, fixed (test only):** after Restart, the `start` poll used the default 5 s; a Firefox reload of the app frame takes ~2.5 s warm with spikes. It now uses the same 15 s budget as `play()`.
- Haptics + Storage `--repeat-each 5` in 3 browsers: **30 / 30 pass**.
- **Loads diagnosis** (scratch script: 5 fresh contexts per browser, first run in a newly launched browser; click → `app.started` / title visible):

  | Browser (Playwright, Windows) | Run 0 (new browser process) | Runs 1–4    | Slow phase                                                                             |
  | ----------------------------- | --------------------------- | ----------- | -------------------------------------------------------------------------------------- |
  | Chromium                      | 0.48 s / 1.1 s              | 0.43–0.47 s | app boot ~0.2 s                                                                        |
  | Firefox                       | **5.8 s / 6.3 s**           | 2.2–2.7 s   | worker cache write 2.3 s cold (0.35–1.4 s warm); `runtime.ready` (SW ready) 2.6 s cold |
  | WebKit                        | 1.8 s / 3.1 s               | 0.8–0.9 s   | unzip + hash ~0.35 s; cold browser start delays the file fetch ~1 s                    |

  Firefox's first Cache Storage write and service worker start in a new browser process exceed the spec's 5 s. The 3 s first-load goal (Chromium, spec) is met: median 0.6 s. Optimizing needs approval (spec › First-load measurement), so this was reported to the user.

- **User decision (2026-11-27): M1.13-a:** warm up each browser once (throwaway context in `beforeAll`), keep 5 s for Loads, no product code change; the cold Firefox cost stays open. **M1.13-b:** CLI `testTimeout: 20_000`.

**CLI flake (noted at the M1.12 commit):** one combined `turbo run build test typecheck lint --force` run failed in `tapframe#test` (no CLI code changed; log not kept). Fixed per M1.13-b: `packages/cli/vitest.config.ts` `testTimeout: 20_000` (test only). CLI unit tests 71 / 71, typecheck, lint ✔.

**Third run (2026-11-27, warm-up + flake fixes):** **37 passed, 0 failed, 2 skipped** (first-load in Firefox/WebKit, by design). Loads: Chromium 1.8 s, Firefox 5.0 s, WebKit 5.4 s test time (including the warm-up for the first test). First load (Chromium, 5 runs): **median 542 ms**; breakdown fetch 7 ms, unzip + hash 89 ms, cache write 51 ms, app boot 229 ms. Watch item: some Firefox/WebKit tests took 13–18 s (WebKit Camera, Storage, Network replay, Routing; Firefox Storage) against ~2–7 s for the rest; they passed, but they're the first place to look if CI is flaky.

**Open (not blocking M1.13):** Firefox cold first load ~5.8 s and warm 2.2–2.7 s (cache write 0.35–2.3 s). Optimizing the runtime's cache write needs approval; candidate for a later task.

**Visual tests (2026-11-27):** `packages/player/e2e/visual.spec.ts`, 18 Chromium screenshots of `.stage` (frame + screen, scale 1): chrome for 4 devices × 2 looks, plus share sheet, purchase sheet, biometric dialog, banner and toast per look (pixel-8 for Android, iphone-16 for iOS). New fixture `ios.tapframe` (platformLook `ios`, `dark-content` on white) in `e2e/fixtures.ts`. Date fixed at 09:41 with `page.clock.setFixedTime` (timers keep running so the runtime boots); animations disabled (Playwright default); the app frame hidden and its area painted `#9ca3af` by a `<style>` added to the player's shadow root (the screenshot `style` option doesn't reach the shadow root: the first baselines showed the app, so they were regenerated). 18 Windows baselines `e2e/visual.spec.ts-snapshots/*-chromium-win32.png`, each checked by eye; 2 more runs 18 / 18; full player E2E 87 passed, 36 skipped (visual in Firefox/WebKit, by design).

- **Bug found by the visual tests (not fixed, needs approval):** iPhone SE + iOS look: `.ios .status { padding: 12px 30px 0 }` (sized for notched iPhones) puts the clock box 3.5 px and the icons 3 px below the 20 px status bar, where the app viewport covers them (measured: bar 98–118, clock 106.5–121.5, icons 107–121). Android look on the SE fits. Proposed fix (player CSS): no top padding on short (no-notch) iOS status bars, then regenerate `chrome-iphone-se-ios`. The current baseline shows the bug.

**`.github/workflows/e2e.yml` (2026-11-27):** PR + push to main, `windows-latest` (matches the Windows baselines), Node 22 (Expo SDK 58 and Metro require `^22.13`; `ci.yml` stays on 20), timeout 60 min. Steps: pnpm install (pnpm store cache via setup-node), `pnpm build`, npm download cache keyed on `fixtures/expo-basic/package-lock.json` + `npm ci` in the fixture, Playwright browser cache keyed on the installed Playwright version (1.65.1) + `playwright install chromium firefox webkit`, then runtime E2E, player E2E (incl. visual), CLI preview E2E, Expo E2E (builds the fixture with the CLI); on failure uploads `test-results/` and `e2e/.out/`. YAML parsed by Prettier; **not run: no GitHub remote (D4)**.

**Full checks (2026-11-27):** `turbo run build test typecheck lint --force` 42 / 42 ✔ (0 cached); `pnpm format:check` ✔; Expo E2E 37 passed / 2 skipped; player E2E 87 passed / 36 skipped.

**Remaining issues / risks**

- Visual baselines are from local Windows 11; GitHub's `windows-latest` (Windows Server) may render fonts slightly differently. Unverified until a remote exists (D4); if they differ, regenerate the baselines from the CI artifacts, don't loosen thresholds silently.
- Firefox cold first load ~5.8 s (M1.13-a); slow-test watch list above.
- Real Safari/iOS untested (D9): the WebKit results are Playwright WebKit on Windows.

**iOS status bar fix (M1.13-g, approved 2026-11-27):** `packages/player/src/element.ts` adds `.screen.compact` when the preset's status bar is ≤ 24 px; `src/ui/styles.ts` `.ios.compact .status { padding: 0 16px }`. The bug was wider than the SE: the iOS look on Pixel 8 and Galaxy S24 (24 px bars) was clipped the same way. 3 baselines regenerated and checked by eye (`chrome-{iphone-se,pixel-8,galaxy-s24}-ios`); visual 18 / 18 twice; player unit tests 70 / 70; `player.js` 13.46 KB gz (limit 40 KB).

**Approval:** ☑ approved 2026-11-27 ("approved").

---

## M1.12: `fixtures/expo-basic` (2026-11-26)

**Status:** ☑ done, approved by the user 2026-11-26 with M1.12-a…c (spec updated). Committed on its own after M1.11 (`e3345ee`).

**Requirement:** ROADMAP M1.12 / spec › Testing › Fixture apps: an Expo (latest SDK, expo-router) app with a "Tapframe Fixture" home, one button per M1 shim writing into `<Text testID="result">`, an AsyncStorage counter ("Count: N"), a `fetch` to `https://api.fixture.test/hello` answered from `seed/network.har`, `/details` and `/settings/delete-account`. Acceptance: builds with the CLI; every button shows a result.

**Plan:** a small hand-written expo-router app (not the default template), standalone npm project like a user's app, installed from Spike 1's lockfile so the SDK 58 versions match what was verified there; shimmed packages added with `npx expo install` (SDK-matched); seeds and options in `tapframe.config.json`. Check: CLI `doctor` + `build`, then click every button through the real `tapframe preview` in 3 browsers.

**Files affected:** `fixtures/expo-basic/`: `package.json`, `package-lock.json`, `app.json`, `tsconfig.json`, `.gitignore`, `README.md`, `tapframe.config.json`, `demo/storage.json`, `demo/network.har`, `app/_layout.tsx`, `app/index.tsx`, `app/details.tsx`, `app/settings/delete-account.tsx` (new; `.gitkeep` removed). Root: `pnpm-workspace.yaml` (`fixtures/*` removed, M1.12-a), `.prettierignore` (`package-lock.json`, `.expo`).

**Changes made:**

- **App:** Expo SDK 58.0.26, React 19.3, RN 0.88.1, expo-router Stack. Home "Tapframe Fixture" with buttons Haptics, Notify, Camera, Location, Share, Buy, Sign in, Save image, Biometric (Sensors comes with its shim in Milestone 3); each writes `<Label>: <result>` (or `<Label>: error …`) into `testID="result"`. Buttons carry `testID="btn-<Label>"`, the counter `counter`, the API line `api`, links `link-details` / `link-delete`, for M1.13.
- **Shimmed packages:** `expo-haptics`, `expo-notifications`, `expo-image-picker`, `expo-location`, `expo-sharing`, `expo-media-library`, `expo-local-authentication`, `@react-native-async-storage/async-storage` (SDK-matched via `npx expo install`, then pinned to the exact lockfile versions), `react-native-iap@12.16.4` and `@react-native-google-signin/google-signin@17.0.0` (exact, M1.12-c).
- **Seeds and config:** `demo/storage.json` seeds `count` = 3; `demo/network.har` holds the `GET https://api.fixture.test/hello` response; `react-native-iap` gets one demo product (`fixture.pro`, "Fixture Pro", $4.99); `/settings/delete-account` is in `exclude`. "Save image" saves a 1×1 PNG data URI (no network).
- **Share result (M1.12-b):** `expo-sharing`'s `shareAsync` resolves without saying how the sheet closed, so the fixture shows `Share: closed`.

**Tests performed / results:**

| Check                                                                                                                      | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit` in the fixture (against the real packages' types)                                                       | ✔                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tapframe doctor`                                                                                                          | 6 web, 10 shimmed, 0 blocking                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tapframe build`                                                                                                           | exit 0 in ~75 s, `dist/dev.tapframe.fixture-1.0.0-<8>.tapframe`, 342 KB                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| every button through the real `tapframe preview` (Playwright Chromium, Firefox, WebKit on Windows; player sheets answered) | all 3: `Haptics: done`, `Notify: shown` (banner "Hello from the fixture" in the player), `Camera: 1080x1440` (sample photo), `Location: 51.5072, -0.1276`, `Share: closed` (sheet → Close), `Buy: purchased` / `Buy: cancelled` (sheet → Buy / Cancel), `Sign in: signed in as Demo User`, `Save image: saved`, `Biometric: success` (prompt → sensor); `Count: 3` → `Count: 4`; `API: Hello from the recorded network` (response `fromServiceWorker`, no network request); details screen, player Back → home; excluded route → toast "Not available in this demo", screen not shown; no page errors |
| combined `turbo run build test typecheck lint --force`                                                                     | 42/42 (the fixture isn't a workspace package; unchanged 855 tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| format, size                                                                                                               | ✔ (unchanged)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

**Security:** no change to the product. The fixture's seeds hold no secrets (the build printed no SEC-R3 warnings); "Save image" and the HAR keep the fixture offline.

**Remaining limitations:** the M1.13 E2E suite isn't written yet (the check above was a session script); the Sensors button waits for the sensors shim (Milestone 3); the share result can't distinguish shared from dismissed (M1.12-b); `npm ci` downloads ~580 packages (one-off per machine/CI run, M1.13 decides CI caching); real Safari/iOS untested.

**Approval:** approved by the user 2026-11-26 with M1.12-a…c. Before the commit: every dependency set to its exact lockfile version (Expo packages were `~` ranges) and the lockfile synced; `rm -rf node_modules && npm ci` (581 packages, ~77 s), rebuild (342 KB) and the click-through again in 3 browsers, all green; core `detectSecrets` finds nothing in the seeds, config or app.json; the API response is `fromServiceWorker`.

---

## M1.11: CLI `preview` and `serve-runtime` (2026-11-26)

**Status:** ☑ done, approved by the user 2026-11-26 with M1.11-a…d (spec updated). Committed on its own after M1.10 (`83aa9d4`).

**Requirement:** ROADMAP M1.11: CLI `preview` (:4280 playground + :4281 runtime, required headers) and `serve-runtime`. Acceptance: headers verified by test; `--no-open`, `--port`, `--file` work; built file plays.

**Plan:** the CLI build copies the runtime site and the playground page (with `player.js`) into `assets/`, like the shims; one small `node:http` static server serves both origins; `preview` builds (or takes `--file`), starts the runtime on `--port + 1` and the playground on `--port`, and opens the browser. Verified by unit tests on real sockets, a Playwright E2E that runs the real binary, and the M1.10 Expo build played through it.

**Files affected:** `packages/cli`: `src/serve.ts`, `src/commands/preview.ts`, `src/preview.test.ts`, `e2e/preview.spec.ts`, `e2e/make-demo.mjs`, `playwright.config.ts` (new); `src/cli.ts` (two commands, `serve` test hooks), `src/assets.ts` (`RUNTIME_DIR`, `PLAYGROUND_DIR`), `src/index.ts`, `src/cli.test.ts` (unknown-command example now `publish`), `tsup.config.ts` (copies runtime + playground), `package.json` (dev deps `@tapframe/runtime`, `@tapframe/player`, `@tapframe/playground` workspace links and `@playwright/test@1.65.1`, already used by runtime and player; `e2e` script), `tsconfig.json` (includes e2e). Root: `.gitignore` (`packages/cli/assets/`), `eslint.config.js`, `pnpm-lock.yaml` (workspace links only). `packages/shims-react-native/src/behavior.test.ts` (flaky test fix, below).

**Changes made:**

- **Static server (`serve.ts`):** GET/HEAD only (405 otherwise); files under one folder (decoded path resolved and checked to stay inside; `..`, backslashes, NUL and bad encodings → 404); content types incl. `.tapframe`, `.woff2`, `.wasm`; `X-Content-Type-Options: nosniff`; `Cache-Control: no-cache` with an ETag (304 on match, M1.11-a); binds 127.0.0.1 and ::1 only (M1.11-c); a taken port → exit 2 with a fix naming which server it was for (M1.11-b/d).
- **Runtime headers (spec › Hosting):** `runtime.html` → `Content-Security-Policy: frame-ancestors *`, never `X-Frame-Options`; `sw.js` → `Cache-Control: no-cache` (as every file here).
- **`tapframe preview`:** `--file <path>` (checked with core `unpack` first: missing or invalid → exit 2) or a full build (M1.10 pipeline); runtime origin on `--port + 1` (default 4281), playground on `--port` (default 4280, M1.11-b) serving `index.html` (its `runtime-origin` rewritten to the actual runtime URL), `player.js` and the demo at `/demo.tapframe` (the page's default `src`); prints both URLs; opens the playground unless `--no-open` (platform opener, failure only warns); runs until Ctrl+C.
- **`tapframe serve-runtime`:** the runtime origin alone on `--port` (default 4281), printing the `runtime-origin` to use.
- **Flaky test fixed (shims):** under the combined run, `camera › image picker` once recorded an extra `location.icon` event: the previous location test used real timers, and its 2 s "icon off" timer fired into the next test's mocked player. That test now uses fake timers (all timer-based shim tests do).

**Tests performed / results:**

| Suite                                                                                                                                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI unit                                                                                                                                                          | 71/71 (10 new): runtime headers on a real socket (`frame-ancestors *`, no `X-Frame-Options`, `no-cache`, content types, `nosniff`, ETag → 304); HEAD, 405, 7 traversal/encoding attempts → 404 without leaking an outside file; taken port → exit 2; `resolveUnder`, `parsePort`; `startPreview` with `--file` (page's `runtime-origin` rewritten, demo bytes served as `application/zip`, `player.js`, runtime on another origin) and without (builds first, serves the built file); commands: `--file --port --no-open` (both URLs printed, nothing opened), without `--no-open` (opener called with the playground URL), exit 2 for missing/invalid `--file`, bad `--port`, taken port; `serve-runtime --port` (headers, no playground files); `--help` |
| Preview E2E (`pnpm --filter tapframe e2e`: real `dist/bin.js preview --no-open --file …` with its copied assets; Playwright Chromium, Firefox, WebKit on Windows) | 6/6: runtime headers over HTTP (incl. `client.js` and the sample photo served); the demo plays in the playground's `<tap-frame>` (state `running`), and a `toast.show` from the app appears in the player                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| M1.10 real Expo build through `tapframe preview --file` (3 browsers)                                                                                              | all OK: player `running`, app rendered with the storage seed, no page errors                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| loopback check                                                                                                                                                    | `serve-runtime`: `http://localhost:4391` → 200; the machine's LAN address → `ECONNREFUSED`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| combined `turbo run build test typecheck lint --force`                                                                                                            | 42/42, 855 tests (cli 71). One run hit the flaky shims test above (fixed), one failed lint on the new E2E script (fixed); 2 green runs after the fixes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| lint, typecheck, format, size                                                                                                                                     | ✔ (size unchanged: runtime 20.81 kB, client 4.43 kB, player 13.44 kB)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**Security:** SEC-C33 (see SECURITY.md). Servers are loopback only, read only, serve nothing outside their folders.

**Remaining limitations:** the E2E isn't part of `pnpm test` (like the runtime and player E2E, run with `pnpm --filter tapframe e2e` after `pnpm build`); preview doesn't rebuild on file changes; HTTPS / real hostnames (not built yet) not covered; real Safari/iOS untested; `--port` moves both servers (runtime = `--port + 1`), so the runtime port can't be set on its own in `preview`.

**Approval:** approved by the user 2026-11-26 with M1.11-a…d. Before the commit: port-clash errors now name the server (`Port 4281 (the runtime origin, --port + 1) is already in use.`), with a test for the runtime-port case.

---

## M1.10: `adapter-expo` build + CLI `build` (2026-11-26)

**Status:** ☑ done, approved by the user 2026-11-26 with M1.10-a…f (spec updated). Committed on its own after M1.9 (`b2927e9`).

**Requirement:** ROADMAP M1.10: config wrapper, Metro wrapper, shim map, env, export, verify, status bar; CLI `build` full pipeline. Acceptance: unit tests for generated wrappers and shim map, incl. R2 on the generated Metro config; a real build of a throwaway Expo app produces a `.tapframe` the runtime accepts; exit codes 3/4/5 exercised; prints `pack` warnings incl. SEC-R3 findings (no values) and maps `invalid-seed` to exit 2.

**Plan:** generated files as pure source generators (unit-testable by loading them in Node), a thin `build()` that runs the spec's steps with injectable `npx expo` runners, and a CLI pipeline with an injectable adapter. Real check on the Spike 1 SDK 58 app (sources copied to the session scratchpad, `node_modules` linked by junction, no new download), played in the assembled runtime through its E2E server.

**Files affected:** `packages/adapter-expo/src`: `wrappers.ts`, `build.ts`, `build.test.ts` (new); `app-info.ts` (`readExpoConfig` extracted), `scan.ts` (`mode: "noop"` for registry packages), `index.ts` (exports, `createExpoAdapter`), `web-allowlist.json` (+4). `packages/cli`: `src/commands/build.ts`, `src/assets.ts`, `src/build.test.ts` (new); `src/cli.ts` (command + `buildAdapter` option), `src/index.ts`, `src/cli.test.ts` (unknown-command example now `preview`), `tsup.config.ts` (rm retries). `packages/core/src/workspace.ts` (rm retries). `packages/shims-react-native/package.json` (rm retries).

**Changes made:**

- **Build step 1 (config):** only `app.json` (or none) → `experiments.baseUrl: "/app"`, `web.output: "single"` (inside `expo` when present). `app.config.<ext>` → renamed `app.config.user.<ext>` plus a same-extension wrapper that loads it with the project's `@expo/require-utils` (TS/ESM, as Expo does) or `require`, calls it with Expo's context, and sets the two fields (on `.expo` when returned). ESM wrapper for `.mjs`/`.mts` and `"type": "module"` packages (M1.10-d).
- **Step 2 (Metro):** an existing `metro.config.*` → `metro.config.user.*`; the generated config (an async function; Metro passes its defaults) keeps the user's config and resolver, adds the shims folder to `watchFolders`, and on web resolves shim-map packages and their subpaths (`expo-file-system/legacy`) to the prebuilt file; requests from inside the shims folder resolve as if from `<workspace>/package.json` (R2). No user config → `expo/metro-config` `getDefaultConfig` from the project. `.cjs` in module packages.
- **Step 3 (shim map):** shimmed scan reports → `<workspace>/.tapframe/shim-map.json`; a shim id without a prebuilt file → exit 3 naming the package, with the `mode: "noop"` fix (M1.10-c).
- **Steps 4–8:** env `EXPO_PUBLIC_TAPFRAME=1 CI=1 NODE_ENV=production`; `npx expo export --platform web --output-dir .tapframe/out --clear` (lines streamed with `--verbose`, 20 min timeout); failure → exit 5 with the last 40 lines; output check (`index.html` exists; the build's own script/link URLs start with `/app/`, M1.10-e) → exit 5 with a `baseUrl` hint; status bar from the resolved config (M1.10-b).
- **CLI `build`:** config plus `--device`/`--look`; detect (exit 3; bare RN without expo → the adapter's exit-3 message); toolchain (exit 4 with the adapter's message); scan (blocking → exit 3 listing each note); app info (config `name`/`id` override; id charset and 60-char name → exit 2); seeds and poster read early, with paths confined to the project (exit 2, SEC-C31); workspace (ULID build id, junction) → adapter build → `injectClient` → files (`app/**`, `seed/storage.json`, `seed/network.har`, `seed/files/**`, `poster.<ext>`) → manifest (format 1; shims from scan plus config mode/options; config `statusBar` wins) → `pack` (warnings printed, `invalid-seed` → exit 2) → `<out>/<id>-<version>-<8>.tapframe` (`--zip-ext` → `.tapframe.zip`) → workspace removed unless `--keep-temp`. Checks run before copying (M1.10-f).
- **Windows cleanup:** the first real build exited 10 on `EBUSY` deleting the workspace (a just-exited Expo/Metro process held it; it could be deleted seconds later). `removeWorkspace` now retries (Node `maxRetries`); a cleanup failure after a good build is a warning naming the folder. The same retries were added to the CLI's `assets/rn-shims` and the shims' `dist` cleanups (one combined run failed in the CLI build under load, log lost; not seen again).
- **Web allowlist (M1.10-a):** `react-native-worklets`, `expo-splash-screen`, `expo-symbols`, `expo-glass-effect`; without them `doctor` and `build` called the default template blocked.

**Tests performed / results:**

| Suite                                                                                                   | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| adapter-expo unit                                                                                       | 47/47 (23 new): `patchAppJson`; `app.json`-only, none, invalid; `app.config.js` CJS function (context passed through) and `{ expo }`; ESM user config in a module package (imported); `.ts` naming; Metro: user config/resolver kept, `watchFolders`, shim + subpath + scoped swaps on web only, everything else to the user's resolver; **R2** (shim-origin requests re-rooted to the project, app requests untouched, a sibling folder not mistaken for the shims folder); default `getDefaultConfig`; function config gets defaults; `.cjs` + ESM user config; shim map + missing file (exit 3 + fix); `mode: "noop"` on a registry package; allowlist; URL check; status bar; full `build()` with a fake `npx` (args, env, streaming, files written) and export failure (last 40 lines) |
| CLI unit                                                                                                | 61/61 (17 new): real `pack`/`unpack` round trip (manifest fields, client scripts first, files, workspace removed); config + flags (`--out`, `--look`, `--device`, `--zip-ext`, `--keep-temp`); seeds + poster zip paths; SEC-R3 warnings printed, JWT value absent from output and packed HAR; exit 3 (no project, bare RN without expo, blocking module with no workspace made), 4 (toolchain), 5 (framework build; workspace still removed, no output), 2 (HAR not JSON, path outside project, missing seed, seed folder, poster type, device, id, bad flags); `--help`; ULID, file names, path confinement, `SHIMS_DIR`                                                                                                                                                                  |
| real build (Spike 1 app: Expo SDK 58.0.26, React 19.3, RN 0.88.1, expo-router; Node 22.18, Windows 11)  | `tapframe doctor`: 18 web, 1 shimmed, 0 blocking. `tapframe build`: exit 0 in ~65–80 s, 1.4 MB file, workspace deleted, real project unchanged (`app.json` identical, no `metro.config`/`app.config`, `node_modules` intact). With `expo-camera` + AsyncStorage added (not installed: Metro serves the shims) and a storage seed: core `unpack` accepts it; client scripts come before the app's; haptics shim in the bundle, no native `ExpoHaptics`; the camera shim imports `react`, which isn't resolvable from the shims folder, so the successful bundle shows R2 working in Metro. Also built with an `app.config.ts` (wrapper via `@expo/require-utils`): `baseUrl` applied, status bar `light-content`/`#123456` from the TS config                                                |
| real build in the runtime (E2E server + stand-in host; Playwright Chromium, Firefox, WebKit on Windows) | all 3 OK: `runtime.loaded` with the manifest; app renders with no console errors; `stored:hello from seed` (storage seed → shim); the 1080×1440 sample photo shown by `CameraView`; pressing the button sent `haptics.impact {"style":"medium"}` to the host; `[tapframe] <package>.<fn>` logged once each; first render 2.1 s / 4.7 s / 3.8 s (not a first-load measurement)                                                                                                                                                                                                                                                                                                                                                                                                               |
| combined `turbo run build test typecheck lint --force`                                                  | 42/42, 845 tests (schema 188, core 156, devices 36, bridge-client 13, adapter-expo 47, runtime 211, shims 63, player 70, cli 61). Two runs failed: once in the CLI build under load (log lost; rm retries added) and once in pnpm's own workspace-state check right after a `package.json` edit (cleared by `pnpm install --offline`, lockfile unchanged). 5 green runs otherwise, 2 of them after the retries                                                                                                                                                                                                                                                                                                                                                                              |
| lint, typecheck, format, size                                                                           | ✔ (size unchanged: runtime 20.81 kB, client 4.43 kB, player 13.44 kB)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Security:** SEC-C30…C32 and new SEC-R12 (see SECURITY.md). Leak check of the real file: no username or absolute path; only the junction test setup put names of folders outside the project into asset URLs (SEC-R12).

**Remaining limitations:** real Safari/iOS untested (WebKit results are Playwright on Windows); `expo-router` routes outside the template's tab layout redirected to `/` in the check (app behaviour, not Tapframe); bare React Native projects, monorepos (hoisted `node_modules`) and `metro.config.ts` user configs not built for real; the runtime isn't bundled into the CLI yet (`preview` / `serve-runtime`, M1.11); `--verbose` streams Expo's output without a spinner.

**Approval:** approved by the user 2026-11-26 with M1.10-a…f.

---

## M1.9: `bridge-client` + React Native shims (2026-11-24 → 2026-11-26)

**Status:** ☑ done, approved by the user 2026-11-26 with M1.9-a…e (adjustments below applied before the commit). Committed on its own after M1.8 (`fbbffb2`).

**Requirement:** ROADMAP M1.9: `bridge-client` + RN shims (M1 list: storage, secure-storage, haptics, notifications, camera (expo-camera, expo-image-picker), location, share, purchases (react-native-iap), auth (google-signin), media-library, biometrics, filesystem) + `noop`; build to `cli/assets/rn-shims/`. Acceptance: each shim's exported names match the registry API, never throws, logs once, reads options from the manifest; unit tests with a mocked `__tapframe`; replies matched only on `replyTo` (wrong `replyTo` ignored); 60 s timeout values.

**Plan:** `bridge-client` wraps `window.__tapframe` (no zod, a test checks it against `@tapframe/schema`). One self-contained file per shim id: bridge-client inlined, `react`/`react-native` external. The CLI build copies them into `assets/rn-shims/`.

**Files affected:** `packages/bridge-client`: `src/index.ts`, `src/index.test.ts`, `package.json`, `tsconfig.json`. `packages/shims-react-native`: `src/shims/*.ts` (13), `src/lib/{fn,permissions,kv,photo,noop,trigger}.ts`, `src/externals.d.ts`, `src/test/{react,react-native,setup}.ts`, `src/api.test.ts`, `src/behavior.test.ts`, `tsup.config.ts`, `vitest.config.ts`, `package.json`, `tsconfig.json`; `src/index.ts` removed. `packages/cli`: `tsup.config.ts` (copy step), `turbo.json` (new: caches `assets/**`), `package.json` (devDependency on the shims, `files` + `assets`). Root: `.gitignore` (`packages/cli/assets/rn-shims/`), `eslint.config.js` (ignore `**/assets/rn-shims/**`), `pnpm-lock.yaml` (workspace links + `jsdom@29.1.1`, already in the repo). `packages/core/src/pack.test.ts` (timeout only), `packages/core/vitest.config.ts` (new, M1.9-e). `packages/runtime`: `scripts/make-sample-photo.mjs`, `public/__tapframe/samples/photo.jpg` (new, M1.9-a). Spec: Prebuilt shims (noop exception), `camera`, `filesystem`, `noop` rows.

**Changes made:**

- **bridge-client:** `emit(type, payload)` (events); `request(type, payload)` → the reply, or the timeout value on no player / wrong reply / 60 s; `shimOptions(shimId)` merges the options of every `manifest.shims` entry using that shim; `platformLook()`; `seedStorage('storage' | 'secureStorage')` from `window.__tapframe_boot.storage`; `seedFileUrl(path)` (stays under `/__seed/files/`); `SAMPLE_PHOTO_URL`; `logOnce(module, fn)`. Never throws.
- **Shims:** each export is wrapped (`asyncFn` / `syncFn`): logs `[tapframe] <package>.<fn>` once and returns a fallback instead of throwing. Enums the APIs need are included (e.g. `ImpactFeedbackStyle`, `AndroidImportance`, `SchedulableTriggerInputTypes`, `Accuracy`, `MediaTypeOptions`, `ErrorCode`, `statusCodes`) so property access never crashes.
  - storage: full AsyncStorage default API incl. callbacks, deep `mergeItem`, `useAsyncStorage`. secure-storage: own namespace, `get/set/deleteItemAsync`, sync `getItem/setItem`, keychain constants.
  - haptics: `haptics.impact` / `haptics.notify` (soft→light, rigid→heavy). share: `share.open`, resolves after the reply.
  - notifications: permissions granted, `ExponentPushToken[tapframe]`, time-interval/date/null triggers fire via setTimeout → `notification.show` + received listeners; repeating/calendar triggers not fired; handler ignored (always shown).
  - location: `options.coords` (default 51.5072, -0.1276), watch emits once, `location.icon` on while watching / 2 s after a one-off read.
  - purchases (react-native-iap v12 API): `options.products`, `purchase.sheet`, listeners, session purchases for `getAvailablePurchases`; cancelled → error listener `E_USER_CANCELLED`, resolves undefined.
  - auth (google-signin): `options.user` or the default; response carries both v13+ `{ type, data }` and the older top-level fields; `getCurrentUser` sync; plain `GoogleSigninButton` (no Google artwork).
  - media-library: downloads relative/http(s)/data/blob URIs via an `<a download>`, toast "Saved to Photos"; `file:` and other schemes only toast.
  - biometrics: `biometric.prompt` with `promptMessage`; Face ID type with the iOS look, fingerprint with Android.
  - filesystem (classic API, also serves `expo-file-system/legacy`): in-memory tree under `file:///demo/documents/` and `file:///demo/cache/`, utf8/base64, info, delete, mkdir, readDirectory, copy/move; seed files fetched lazily from `/__seed/files/<path>`; paths outside `/demo/` read as missing.
  - camera: picker + `CameraView` (sample photo filling the box, ref `takePictureAsync`), `camera.capture` before returning; `options.photo` (seed file) else `/__tapframe/samples/photo.jpg`; `options.webcam: true` → `getUserMedia` (live `<video>` preview / one frame for `launchCameraAsync`), falling back to the sample photo.
  - noop: a Proxy module built as **CommonJS** (`module.exports`), so any named import resolves under Metro; `__esModule: true`, `default` = itself, `then` and React statics undefined; logs `[tapframe] noop.<name>`.
- **Build:** `dist/<id>.js` (12 ESM + `noop.js` CJS), unminified (Metro compiles them again). The CLI's `onSuccess` copies them to `packages/cli/assets/rn-shims/`; a turbo cache hit restores that folder (verified).
- **Approved adjustments (2026-11-26):**
  - M1.9-a: original abstract sample photo (1080×1440 JPEG, 36 KB) generated by `runtime/scripts/make-sample-photo.mjs` with Playwright's Chromium canvas, seeded (re-run gives the same bytes, md5 `59f9846f…`); copied to `dist/__tapframe/samples/photo.jpg` by the runtime build.
  - M1.9-b: ESM checked and ruled out: an ESM Proxy module turned into CommonJS as Metro does exposes only `default` (named imports `undefined`), so `noop.js` stays CJS; the exact reason is now in spec › Prebuilt shims and the `noop` row.
  - M1.9-c / M1.9-d: limitation and webcam behaviour documented in the spec's `filesystem` and `camera` rows.
  - M1.9-e: `packages/core/vitest.config.ts` with `testTimeout: 20_000` (test-only).
- **Flaky test (core, pre-existing):** `pack.test.ts` 50 MB test: 34.3 s under the combined build+typecheck+lint+test run (limit was 30 s; ~20–30 s otherwise). Timeout now 120 s; the limit is on the compressed size, so the test can't be lighter.

**Tests performed / results so far:**

| Suite                                                  | Result                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| bridge-client unit                                     | 13/13: agrees with schema (60 s, timeout replies); emit with/without player; each request gets its own reply, a reply to another request of the same type doesn't settle it (client.js matches by `replyTo`, runtime `client.test.ts`); 60 s timeout per type; wrong/garbage reply → timeout value; options merge; seed storage; seed URLs |
| shims unit                                             | 63/63: `api.test.ts` (node env) registry names per package, never throws/rejects with 7 argument sets with and without a player, logs once; `behavior.test.ts` (jsdom) per-shim behaviour incl. 60 s purchase timeout, noop interop                                                                                                        |
| built output                                           | no bridge-client imports left; only `react` / `react-native` imported; `dist/noop.js` checked with `require`                                                                                                                                                                                                                               |
| `pnpm test --force` (normal parallel)                  | 5/5 full runs green (17/17 tasks)                                                                                                                                                                                                                                                                                                          |
| combined `turbo run build test typecheck lint --force` | 2026-11-24: unstable on this 4-core machine (core `workspace.test.ts` 5026/5065 ms vs vitest's 5 s default; shims worker start timeout before `api.test.ts` moved to the node env). **2026-11-26 re-run: 3/3 green (42/42 tasks, ~2 min 17 s each)** after the node-env move. M1.9-e decides whether to add headroom anyway                |
| final (2026-11-26, after adjustments)                  | combined `turbo run build test typecheck lint --force`: 42/42 tasks; 805 tests (schema 188, core 156, devices 36, bridge-client 13, adapter-expo 24, runtime 211, shims 63, player 70, cli 44)                                                                                                                                             |
| packaged assets / cache                                | `runtime/dist/__tapframe/samples/photo.jpg` present (same md5 as source); after deleting `cli/assets/rn-shims/` and `runtime/dist/`, `turbo run build` gave 8/8 cache hits and restored all 13 shims and the photo                                                                                                                         |
| lint, typecheck, format, size                          | ✔ (size unchanged: runtime 20.81 kB, client 4.43 kB, player 13.44 kB)                                                                                                                                                                                                                                                                      |

**Next steps to finish M1.9:**

1. ~~Re-run the combined pipeline~~ 3/3 green; ~~review the diff~~ no defects; ~~approval~~ 2026-11-26; ~~apply adjustments + final checks~~ done.
2. Next: M1.10.

**Remaining limitations:** `noop.js` is CJS inside a `"type": "module"` folder: fine for Metro (verified by reasoning, not yet by a real Metro run: M1.10); the runtime isn't bundled into the CLI yet (later milestone), so the sample photo ships with `@tapframe/runtime`; `readDirectoryAsync` lists seed files only after they've been read (M1.9-c); `react-native-purchases`, `expo-apple-authentication`, `expo-sensors` are Milestone 3 (their registry entries point at shim ids whose M1 files cover only react-native-iap / google-signin); react-native-iap `useIAP`/`withIAPContext`, expo-file-system's new object API (SDK 54 `File`/`Directory`), picker `base64`/`exif` aren't covered; media-library can't download `file:///demo/…` files (separate bundles, separate memory); components rendered with test fakes only, not real React (first real run is M1.10/M1.12).

**Approval:** approved by the user 2026-11-26 with M1.9-a…e.

---

## M1.8: `adapter-expo` detect, checkToolchain, readAppInfo, scan + CLI `doctor` (2026-11-23)

**Status:** ☑ approved 2026-11-24, with decisions M1.8-a…d.

**Requirement:** ROADMAP M1.8: `adapter-expo` detect, checkToolchain, readAppInfo, scan (+ registry, web allowlist); CLI `doctor`. Acceptance: `scan()` tests on fake `package.json` + `node_modules` trees, one per scan rule; Node check against the installed `expo`'s `engines.node` (fallback `>=20`, exit 4); `react-dom`/`react-native-web`/`@expo/metro-runtime` checked via `require.resolve` from the project (S1-node, S1-runtime); `doctor` exit 1 iff any blocking; `--json`. The user's M1.7 approval: Expo detection in M1.8; lightweight, modular, backward-compatible; no unnecessary dependencies, features or architecture changes.

**Plan:** the adapter types (`Adapter`, `ModuleReport`, `BuildContext`, `BuildOutput`) as types only in `@tapframe/core`, shared by CLI and adapters; adapter failures as three new `CoreError` codes that the CLI maps to exit 3/4/5. `adapter-expo` as small modules (detect, project reading, scan, toolchain, app info, registry, allowlist, process runner), every process call injectable so no test spawns `npx`. `build` is M1.10.

**Files affected:** `packages/core/src/{adapter.ts,errors.ts,index.ts}`, `packages/core/src/zip.test.ts` (timeout only, see below); `packages/adapter-expo`: `src/{index,detect,project,scan,toolchain,app-info,run,registry}.ts`, `src/web-allowlist.json`, `src/semver.d.ts`, `src/adapter.test.ts`, `package.json`, `vitest.config.ts`; `packages/cli`: `src/commands/doctor.ts`, `src/cli.ts`, `src/errors.ts`, `src/commands/init.ts`, `src/cli.test.ts`, `package.json`; `pnpm-lock.yaml`; spec (doctor row, Adapter interface); DECISIONS, SECURITY, ROADMAP, this file.

**Changes made:**

- **detect:** `expo` in `dependencies` → `expo`; else `react-native` + `react-native-web` → `react-native`; else false. `assertExpoInstalled` gives the spec's exit-3 message for bare React Native without `expo` (for `build`, M1.10). `init` now uses the detectors expo, react-native ("Detected an Expo project.").
- **scan:** one report per `dependencies` entry: registry (the spec's 16 packages) → shimmed; allowlist (`@react-navigation/*` as a prefix) → web; `*.web.js`/`*.web.ts` anywhere in the package (nested `node_modules` skipped, symlinks not followed, depth ≤ 8, ≤ 20,000 entries) or `expo-module.config.json` listing `web` → web; `android/`/`ios/` or an Expo module without web → blocking with the no-op fix, or shimmed `noop` when the config says `mode: "noop"`; else web. Plus M1.8-a (framework packages ignored) and M1.8-b (not installed → blocking).
- **checkToolchain(projectDir):** Node against the installed `expo`'s `engines.node` (missing or invalid → `>=20`) with the spec's message; `npx expo --version` in the project; `react-dom`, `react-native-web`, `@expo/metro-runtime` via `createRequire(project).resolve('<pkg>/package.json')`, failing with `Run: npx expo install react-dom react-native-web @expo/metro-runtime`. Never installs anything.
- **readAppInfo:** `npx expo config --json --type public`; `name`, `version` (default `1.0.0`), id from `android.package` → `ios.bundleIdentifier` → `slug`; tolerates notices before the JSON; failures → `toolchain-missing` (with the last 40 lines) or `unsupported-project`, each with a fix.
- **doctor:** config notice and unknown-key warnings, project detection (none → exit 3), scan, one line per dependency (works on web / shimmed (shim) / blocking: note / ignored), a summary; exit 1 iff anything blocks. `--json`: only the JSON report on stdout, messages on stderr.
- **Exit codes:** `unsupported-project` → 3, `toolchain-missing` → 4, `framework-build-failed` → 5.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test --force` (15 full runs), `prettier --check .`, `pnpm size`; the built binary on a hand-made project tree (`init`, `doctor`, `doctor --json`, the no-op config, a folder without a project); 1 mutation check.

**Test results:**

| Suite                                | Result                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| adapter-expo unit                    | 24/24: detect 4; scan 12 (one or more per rule: registry, allowlist, `.web` files, nested `node_modules`, `expo-module.config.json` web, native folders, Expo module without web, no-op config, pure JS, framework packages, not installed, dependencies only); checkToolchain 4 (engines range, fallback `>=20`, `npx expo --version`, `require.resolve` incl. indirect); readAppInfo 4 |
| CLI unit                             | 44/44 (+10: doctor 7, init with the Expo detectors 2, exit codes 3/4/5 1)                                                                                                                                                                                                                                                                                                                |
| other unit suites                    | core 156, schema 188, devices 36, runtime 211, player 70                                                                                                                                                                                                                                                                                                                                 |
| built binary                         | `init` detects Expo; `doctor` exit 1 with the blocking line and its fix; `--json` parses; with the no-op config exit 0; no project → exit 3                                                                                                                                                                                                                                              |
| mutation                             | `doctor` always returning 0 → 2 tests fail                                                                                                                                                                                                                                                                                                                                               |
| lint, typecheck, build, format, size | ✔ (sizes unchanged)                                                                                                                                                                                                                                                                                                                                                                      |

**Flaky test found and fixed (core, pre-existing):** `zip.test.ts` "rejects more than 20,000 entries before decompressing" takes ~2.5 s alone and passed vitest's 5 s default when all packages' tests ran in parallel. It now has a 20 s timeout, like the 50 MB pack test's 30 s. Two failing full runs happened right after that change without the failing test's name being captured; the next 12 full runs (`pnpm test --force`) all passed.

**Security checklist:** (1) `doctor` writes nothing; the adapter only reads the project (package.json, `node_modules` metadata, `expo-module.config.json`). (2) Untrusted input: the project's JSON files are parsed defensively (invalid → a CoreError with a fix, or treated as "Expo module without web"); the package search is bounded and doesn't follow symlinks. (3) No network from our code; `npx expo --version` and `npx expo config` run the project's own Expo CLI in the project folder (stdin closed, 120 s timeout). (4) Nothing outside the project folder is read except Node's normal resolution from the project root. (5) Error output shows at most the last 40 lines of Expo's output, as the spec asks for build errors. (6) New dependencies: `execa@9.6.1` (spec-chosen; 9.x because 10 needs Node 22) and `semver@7.8.6` (M1.8-c), exact, no install scripts.

**Decisions:** M1.8-a…d approved as implemented (DECISIONS.md).

**Remaining limitations:** `checkToolchain` and `readAppInfo` are implemented and unit-tested but first used by `build` (M1.10), so exit 4 is exercised at the mapping level only; no real Expo project has been scanned yet (`fixtures/expo-basic` is M1.12); monorepo hoisting is Milestone 3 (packages are looked up in the project's own `node_modules`); Flutter detection is M2.

**Pre-commit check (2026-11-24):** `turbo run test typecheck lint --force`: 37/37 tasks, 729 tests (schema 188, devices 36, core 156, adapter-expo 24, player 70, runtime 211, CLI 44); `pnpm -r test` once more, all pass; `prettier --check .` clean. The core flaky test did not recur.

**Approval:** approved by the user 2026-11-24 (M1.8-a…d as implemented).

---

## M1.7: CLI skeleton (2026-11-23)

**Status:** ☑ approved 2026-11-23, with decisions M1.7-a and M1.7-b.

**Requirement:** ROADMAP M1.7: arg parsing, exit codes, logger/spinner, `--version`, `--help`, `init`. Acceptance: `init` writes the config, refuses to overwrite without `--force`, appends `.gitignore` entries once; invalid args exit 2 with field path + fix; prints `CONFIG_DEFAULTS_NOTICE` when no config exists and each unknown-key warning. Spec › CLI package (Commands, Exit codes), Tech stack (citty, picocolors + a tiny spinner), rule 8 (plain English with a fix).

**Plan:** citty (D1) defines the commands and renders usage; a small `run(argv, io)` does the dispatch so every outcome maps to a spec exit code (citty's `runMain` always exits 1 and doesn't reject unknown options). Streams, cwd and env are injected so everything is tested in-process. No adapter code: `init`'s framework detection takes detectors, which the adapters provide from M1.8.

**Files affected:** `packages/cli`: `src/{bin,index,cli,errors,logger,args,config,gitignore}.ts`, `src/commands/init.ts`, `src/cli.test.ts`, `package.json` (bin, exports, build/test scripts, dependencies), `tsup.config.ts`, `vitest.config.ts`; `pnpm-lock.yaml`; DECISIONS, SECURITY, ROADMAP, this file.

**Changes made:**

- **Dispatch and exit codes:** `--version`/`-v`, `--help`/`-h` (root or per command, never runs the command), no command → usage + exit 2, unknown command → exit 2 listing the commands. `CliError(exitCode, message, fix, details)`; `CoreError` `invalid-config`/`invalid-seed` → 2; anything else → 10, "Something went wrong" + a fix, stack only with `--verbose`.
- **Argument checks:** unknown options, stray positionals, a string option without a value, a value on a switch → exit 2 as `--flag: problem` + `Fix:`. `--device` must be a preset key, `--look` `android` or `ios`.
- **Logger and spinner:** results on stdout, warnings and errors on stderr; errors list each detail and the fix. Colour only on a TTY (NO_COLOR, TERM=dumb off; FORCE_COLOR on); citty's usage text is stripped of colour too. The spinner animates only on a TTY outside CI, otherwise prints plain lines.
- **`init`:** asks the detectors in order and reports the first match; with no detectors yet (M1.7-a) it warns that framework detection isn't available yet, with detectors and no match it warns that no project was found; writes `tapframe.config.json` (`device`, `look`, `startPath`) with an exclusive create, so an existing config is never replaced without `--force`; appends `.tapframe/` and `dist/*.tapframe` to `.gitignore` once (equivalent spellings count, CRLF kept, file created if missing).
- **Config loading for later commands:** `loadProjectConfig` prints `CONFIG_DEFAULTS_NOTICE` without a config and one warning per unknown key.
- **Build:** `dist/bin.js` (the `tapframe` binary, shebang) and `dist/index.js` + types; dependencies stay external.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, `prettier --check .`, `pnpm size`; CLI unit tests (in-process, real temp folders); the built binary run by hand (`--version`, `--help`, `init` variants, errors); 1 mutation check.

**Test results:**

| Suite                                | Result                                                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI unit                             | 34/34: version/help 3, invalid args 11, init 8, config loading 3, exit-code mapping 1, arg helpers 2, .gitignore 2, logger 4                         |
| other unit suites                    | core 156, schema 188, devices 36, runtime 211, player 70 (unchanged)                                                                                 |
| built binary                         | `--version` 0; `--help`, `init --help` 0, plain text in a pipe; `init` 0; again 2; `--force` 0; `--colour`, `--device nope`, `build`, no command → 2 |
| mutation                             | `init` always overwriting → the "refuses to overwrite" test fails                                                                                    |
| lint, typecheck, build, format, size | ✔                                                                                                                                                    |

**Security checklist:** (1) writes only `tapframe.config.json` and `.gitignore` in the current folder, both required by the spec; the config with an exclusive create unless `--force`; `.gitignore` only appended. (2) Reads argv (validated) and `.gitignore`; config loading uses core's validated `loadConfig`. (3) No network, no postMessage. (4) Nothing outside the project folder. (5) Errors print messages, not file contents; stacks only with `--verbose`. (6) New dependencies `citty@0.2.2` (MIT) and `picocolors@1.1.1` (ISC): exact versions, both chosen by the spec (D1, Tech stack), no dependencies of their own, no install scripts.

**Decisions (approved 2026-11-23):**

- **M1.7-a:** keep the M1.7 behaviour: `init` warns clearly that framework detection isn't available yet and still writes the config. Expo detection comes in M1.8. (On approval the "no project found" wording was replaced, for the no-detector case, by "Framework detection isn't available yet, so the project type wasn't checked."; +1 test.)
- **M1.7-b:** an existing config → exit 2; neither the config nor `.gitignore` is changed unless `--force` is passed (verified with the built binary: `.gitignore` byte-identical after the refused run).

**Remaining limitations:** `doctor`, `build`, `preview`, `serve-runtime` come in M1.8–M1.11 (the config loader is ready for them); `init` writes the commonly edited fields (`device`, `look`, `startPath`), not every default; CoreError codes other than `invalid-config`/`invalid-seed` map to 10 until `build` (M1.10) gives them their codes; the citty usage line reads `tapframe [OPTIONS] init` (citty's format).

**Approval:** approved by the user on 2026-11-23 (with M1.7-a, M1.7-b).

---

## M1.6: `size-limit` in CI (2026-11-23)

**Status:** ☑ approved 2026-11-23.

**Requirement:** ROADMAP M1.6: `size-limit` wired into CI (entries already added in M1.3–M1.5). Acceptance: CI fails when a budget is exceeded, verified by a temporary oversize check. Spec › Size budgets: player.js ≤ 40 KB, runtime.js + sw.js ≤ 30 KB, client.js ≤ 15 KB gzipped.

**Plan:** one CI step, `pnpm size`, after `pnpm build` (turbo's `size` task already depends on `build`). No new dependencies or config.

**Files affected:** `.github/workflows/ci.yml`; ROADMAP, DECISIONS, SECURITY, this file.

**Changes made:** `- run: pnpm size` after `pnpm build` in the `check` job (ubuntu-latest and windows-latest).

**Tests performed:** `pnpm size` with the real budgets; temporary oversize check (player.js limit set to 1 KB, then restored); `prettier --check .`.

**Test results:**

| Check                       | Result                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm size`, real budgets   | exit 0: player.js 13.44 kB / 40 kB; runtime.js + sw.js 20.81 kB / 30 kB; client.js 4.43 kB / 15 kB                        |
| `pnpm size`, player.js 1 KB | exit 1: "Package size limit has exceeded by 12.44 kB"; turbo reports `@tapframe/player#size` failed, so the CI step fails |
| restored                    | exit 0; `packages/player/package.json` unchanged                                                                          |

**Remaining limitations:** the workflow has not run on GitHub yet (D4: no remote); the oversize check was run locally with the same command the CI step runs.

**Approval:** approved by the user on 2026-11-23.

---

## M1.5: player `<tap-frame>` (2026-11-21)

**Status:** ☑ approved 2026-11-23, with decisions M1.5-a, M1.5-b and M1.5-h implemented (see "Approval decisions" below).

**Requirement:** Spec › Player package (element, attributes, JavaScript API, lifecycle, acting out bridge messages, status and bottom bars, scaling, controls, styling hooks, error codes), ESM + IIFE builds, `size-limit` entry. ROADMAP acceptance: unit tests for scaling math, attribute parsing, state machine, clock `HH:MM`, wrong source/origin rejected, same-origin runtime refused; the sample file plays in the playground; ≤ 40 KB gz. The user's instructions: follow the spec and roadmap strictly, no unnecessary dependencies, features or architecture changes; modular, lightweight, secure, thoroughly tested. Out of scope by ROADMAP: phone/tablet overlay (M3.1), visual tests (M1.13), analytics forwarding (not built yet).

**Before M1.5:** M1.3 and M1.4 committed separately (`053fcf2`, `2cf0949`), each state built and tested on its own first; clean tree, no stashes, no CRLF, no build output in git.

**Plan:** pure modules for every decision (attributes, geometry/scaling, state machine, clock, bridge validation, fetch with progress, error texts), the drawn system UI in its own module, and one element class that wires them. No new external dependencies: `@tapframe/devices` is bundled; payloads are checked by hand-written validators with an agreement test against the schema. Prove it in jsdom and in 3 real browsers against the real runtime.

**Files affected:** `packages/player`: `src/index.ts`, `src/element.ts`, `src/lib/{attributes,geometry,state,clock,bridge,load,errors}.ts`, `src/ui/{styles,icons,system}.ts`, `src/lib/lib.test.ts`, `src/element.test.ts`, `e2e/{fixtures.ts,global-setup.ts,server.mjs,player.spec.ts,pages/players.html}`, `package.json`, `tsup.config.ts`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`; `pnpm-lock.yaml` (importer only); spec (Player section clarifications); DECISIONS, SECURITY, ROADMAP, this file.

**Changes made:**

- **Element:** shadow DOM with stage, frame SVG, screen (status bar with `HH:MM` clock ticking on the minute, signal/wifi/battery, location and vibration icons; viewport; bottom bar pill), poster with play button and progress ring, error/ended card, controls. Attributes: `src`, `device`, `color`, `autoplay` (visible via IntersectionObserver at 30 %, click, off), `controls`, `poster`, `scale`, `theme`, `start-path`, `runtime-origin` (`api-origin` is later: hosted ids show `unsupported-src`).
- **Lifecycle:** fetch with streamed progress (50 MB limit by header and by bytes) → iframe created on play with the exact sandbox, never moved → `runtime.ready` (10 s) → `runtime.load` with a copy of the file and a new random session id, posted only to the runtime origin → `runtime.loaded` (20 s) → manifest applied (device, status bar colours, name) → `ready` + `start`. Session timer from `session.maxMinutes` ("Demo ended · Restart", `end` reason `timeout`), `__testSessionMs` for local runtimes only.
- **API:** `ready`, `start()`, `restart()` (`system.reset`, wait 3 s for `runtime.ready`, else a new iframe; then a new session), `stop()` (`end` reason `user`), `navigate()`, `setDevice()`, `state`; events `ready`, `start`, `screen`, `end`, `error`.
- **Acting out:** haptics shake the stage 200 ms (reduced motion → vibration icon 600 ms); notification banner (look-specific, 4 s, tap to dismiss); share sheet (Copy link / Close); purchase sheet (spinner 1 s, check, `purchased`); biometric dialog (fingerprint for Android, face for iOS); camera shutter flash 150 ms then `{ ok: true }`; toast 2.5 s; location icon; `app.started`/`app.route` → `screen`.
- **Scaling and controls:** ResizeObserver `fit` scaling (also by height in full screen) or a fixed scale; restart, back, rotate (iframe sizes swap in place), device menu (presets + "No frame"), fullscreen; real labelled buttons.
- **Errors:** `fetch-failed` (Retry), `too-large`, `runtime-timeout` (Retry), `sw-unavailable` (Open demo in a new tab), `integrity`, `unsupported-format`, `unsupported-src`, `same-origin-runtime` (console error, nothing fetched).
- **Builds:** ESM `dist/index.js` + types and IIFE `dist/player.js` (12.11 kB gz / 40 kB), define guard.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm test --force`, `pnpm build`, `prettier --check .`, `pnpm size`; player unit tests on Node 20.20.2; player E2E in Chromium, Firefox and WebKit (full run, then 2 repeats, then a final run on a fresh build); runtime E2E as a regression check; 1 mutation check.

**Test results:**

| Suite                          | Result                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| player unit                    | 50/50 (30 pure-module tests, 20 element tests in jsdom), Node 22 and 20                    |
| player E2E (19 tests × 3)      | 57/57 per run; 114/114 over 2 repeats; final run 57/57                                     |
| runtime E2E (regression)       | 51/51; the WebKit live-cookie test is still the expected failure on Windows (SEC-R10)      |
| other unit suites              | runtime 200, core 156, schema 184, devices 36 (unchanged)                                  |
| size                           | player.js 12.11 kB / 40 kB; runtime.js + sw.js 20.07 kB / 30 kB; client.js 4.43 kB / 15 kB |
| lint, typecheck, build, format | ✔                                                                                          |

E2E coverage: the sample file plays in `apps/playground`; poster → ready/start/screen events, status bar colours, sandbox and title; haptics (stage `shaking`), notification banner, toast, location icon, camera; share (dismissed and shared), purchase (purchased), biometric (true); routing with screen events for both screens and the back control; excluded route toast; restart resets storage to the seed; session timer (`__testSessionMs` = 3000) → "Demo ended" + `end` timeout, then Restart; two players keep their own state; rotate, device menu and `setDevice` resize in place without reloading; fit scaling; labelled, keyboard-focusable controls; `stop()`; forged messages from the host page ignored; errors `integrity`, `fetch-failed` (+ Retry), `unsupported-src`, `same-origin-runtime` (console error, no iframe), `runtime-timeout` (10 s).

**Security verification:** messages accepted only from the player's own iframe at the runtime origin, with valid payloads (unit + E2E forged message); everything posted with the runtime origin as target; session ids 128-bit random; same-origin runtime refused before any fetch; demo strings rendered as text (an `<img onerror>` toast stays text), remote notification icons never loaded. Mutation check: dropping the origin check makes 2 unit tests fail. SECURITY.md: SEC-C24…C27, SEC-R5 and SEC-R7 closed, new SEC-R11.

**Bugs found and fixed:** `__testSessionMs` set before `player.js` loaded was wiped when the element upgraded (class-field initializer); found by E2E, fixed and unit-tested.

**Approval decisions (2026-11-23):** the user approved M1.5 subject to three decisions, implemented before the commit.

- **M1.5-h / SEC-R11, Option 2 (secure new-tab fallback):** `runtime.html` opened as a top-level tab is a **tab shell** (`runtime/src/lib/tab-shell.ts`): it says `runtime.connect` to its opener, takes the `MessagePort` the player answers with, sets `window.opener = null`, and only then starts the normal runtime in a same-origin sandboxed iframe, relaying between the port and that frame. The player posts to the tab's window only that once, then uses the port only; `stop()` and the session timer send `runtime.close` and the tab closes itself (Chromium and WebKit refuse `popup.close()` from the host once the opener is severed; found by E2E). runtime.js and client.js no longer fall back to `window.opener`; `runtime.html` CSP gains `frame-src 'self'`. Refuses to run if the opener can't be nulled; not offered without `MessageChannel`. Bug fixed on the way: the old `#openNewTab` took its token before `#teardown()` bumped it, so the fallback could never reach `running`.
- **M1.5-b, Option 1:** the player reads `manifest.json` from the downloaded file before creating the iframe (`player/src/lib/manifest.ts`: central directory by hand, stored or `DecompressionStream('deflate-raw')`, 256 KB cap) and adds `allow="camera"` only when the camera shim has `options.webcam === true`. No player attribute. The tab shell gets the same decision in `runtime.connect`.
- **M1.5-a:** `nav` attribute, `gesture` (default) or `three-button` (Android look only): a 48 px bar with back (`system.back`), home (`system.navigate` to `start-path` or the manifest `startPath`) and an inert recents button; the iframe is 32 px shorter. No manifest change.

**Files affected by the decisions:** player `src/element.ts`, `src/lib/{attributes,bridge,manifest}.ts`, `src/ui/{icons,styles}.ts`, tests `src/element.test.ts`, `src/lib/{lib,manifest}.test.ts`, E2E `e2e/{fixtures.ts,server.mjs,player.spec.ts,pages/players.html,pages/sw-blocked.html}`; runtime `src/runtime.ts`, `src/lib/tab-shell.ts` (+ test), `src/client/{install,bridge}.ts`, `src/client/client.test.ts`, `public/runtime.html`; schema `src/bridge.ts` (+ test); spec; DECISIONS, SECURITY, ROADMAP, this file.

**Tests after the decisions:** `pnpm -r lint`, `pnpm -r typecheck`, `pnpm build`, `pnpm -r test`, `prettier`, `pnpm size`; player E2E and runtime E2E in Chromium, Firefox and WebKit; 1 mutation check.

| Suite                          | Result                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| player unit                    | 70/70 (lib 32 incl. `nav` and port parsing, manifest reader 7, element 31 incl. nav 3, camera 2, new tab 6)                                   |
| player E2E (23 tests × 3)      | 69/69: + webcam `allow="camera"`, + `nav=three-button`, + new tab (bridge both ways, restart, close), + new tab attack (opener, named window) |
| runtime unit                   | 211/211 (+10 tab shell, +1 client never talks to `opener`)                                                                                    |
| runtime E2E (regression)       | 51/51 (the WebKit live-cookie test stays `test.fail`, SEC-R10)                                                                                |
| other unit suites              | schema 188 (21 message types), core 156, devices 36                                                                                           |
| size                           | player.js 13.42 kB / 40 kB (was 12.11); runtime.js + sw.js 20.75 kB / 30 kB (was 20.07); client.js 4.43 kB / 15 kB                            |
| lint, typecheck, build, format | ✔                                                                                                                                             |

**Security verification of the decisions:** in all 3 browsers the tab shell and the app frame see `window.opener`, `top.opener` and `parent.opener` as `null`; demo code assigning `opener.location` does nothing and the host URL is unchanged; `window.open('', <host window name>)` from the demo opens a fresh window, not the host; the player ignores window messages from the tab after connecting and checks port messages like any other. Mutation check: not nulling the opener fails 7 tab-shell unit tests. SECURITY.md: SEC-R11 closed, SEC-C28 and SEC-C29 added, SEC-C24 updated.

**Remaining limitations:** no test browser blocks service workers in frames on its own, so E2E forces `sw-unavailable` with a test runtime origin (:4284) that answers the framed `runtime.html` with that error; in the new tab the player's sheets, banners and toasts are still drawn on the host page, out of the visitor's sight (replies time out as dismissed/cancelled after 60 s), as before; the tab stays in the host's browsing context group (inherent to `window.open` without `noopener`); phone/tablet overlay is M3.1; visual tests are M1.13; real Safari/iOS untested (D9), WebKit results are Playwright WebKit on Windows only; size-limit in CI is M1.6; `tapframe preview` (M1.11) will serve the playground the way the E2E server does now.

**Approval:** approved by the user on 2026-11-23 (with decisions M1.5-a, M1.5-b, M1.5-h).

---

## M1.4: client.js + security decisions SEC-R1, SEC-R3 (2026-11-21)

**Status:** ☑ done, approved 2026-11-21.

**Requirement:** Spec › Runtime origin › Client script (all 10 responsibilities; Flutter pointer conversion stays M2.5), `size-limit` entry (≤ 15 KB gz). ROADMAP acceptance: jsdom unit tests for the global API, storage isolation, vibrate, route messages, exclude handling, player commands, look-font aliases (7 names, never `system-ui`/`sans-serif`); smoke test in the sample app. Plus the user's decisions from the M1.3 approval:

- **SEC-R1:** session-level isolation for IndexedDB and cookies; names are not a security boundary on a shared origin; if one demo's JS can't be kept out of another's storage, document it and keep sensitive data off the shared origin; per-project origins before publishing.
- **SEC-R3:** `tapframe build` removes Authorization, Cookie, API-key and Set-Cookie headers before packaging; detects potential secrets across URLs, headers and request/response bodies; warns without showing values.
- Keep the Windows WebKit limitation documented; no real Safari claims; automated security tests for both; existing tests keep passing; no work outside the agreed scope.

**Plan:** client.js as small, unit-tested modules (bridge, storage, routes, touch, look) wired by `installClient(win, boot)`, so jsdom tests run the same code. SEC-R3 in `core.pack`, so the build and every other packaging path get it. Prove both in the browser: E2E isolation tests in 3 browsers, including tests that pin down what is **not** guaranteed, plus mutation checks.

**Files affected:**

- `packages/runtime`: `src/client.ts`, `src/client/{bridge,storage,routes,touch,look,install}.ts` + `client.test.ts`, `src/lib/idb-names.ts`, `src/sw.ts` (stale-database cleanup, `session.ended`, session.js binding, `playerOrigin`), `src/runtime.ts` (`playerOrigin`), `src/lib/session-files.ts` (+ test), `tsup.config.ts` (client entry, fonts), `package.json` (client budget, dev deps), `e2e/{helpers,client.spec,isolation.spec}.ts` (new), `e2e/{fixtures,smoke.spec}.ts`, `e2e/host.html`, `e2e/server.mjs`
- `packages/core`: `src/secrets.ts` + `secrets.test.ts` (new), `pack.ts` (`cleanSeeds`, `PackResult.secrets`), `errors.ts` (`invalid-seed`), `index.ts`
- `packages/schema`: `bridge.ts` (`app.started.appBootMs`)
- Spec, DECISIONS, SECURITY, ROADMAP, this file; `pnpm-lock.yaml`

**Changes made:**

- **client.js (4.43 kB gz / 15 kB):** frozen `window.__tapframe` (`send` resolves replies by `replyTo` or after 60 s with the schema's timeout values; `on` returns an unsubscribe); talks only to the player window at `playerOrigin` and accepts only `system.*` requests and replies from it; `navigator.vibrate` → `haptics.impact` medium; `app.route` without `/app` and `__s`, only on change; excluded routes go back + toast; `system.back/navigate/reset` (`navigate` paths checked like `startPath`); finger dot, `cursor: none`, drag-to-scroll with 6 px threshold, 0.95 momentum and click cancelling (not for Flutter); phone-feel CSS; 14 `@font-face` rules (7 aliases × latin/latin-ext) to Roboto or Inter; `app.error` (≤ 200 chars, ≤ 20 per page) and `network.miss` forwarding; `app.started { path, appBootMs }` on `load`.
- **SEC-R1:** in-memory `localStorage`, `sessionStorage` and cookie jar (on `Document.prototype`), `cookieStore` removed; IndexedDB prefixed `tapframe:<sessionId>:` on `IDBFactory.prototype` with the prefix hidden; databases deleted on `pagehide`, before reset, by the worker on `session.ended` (sender's own session only) and by the worker's cleanup for sessions with no open page. Documented as **not** a boundary (spec, SECURITY.md SEC-R1).
- **SEC-R3:** `core.pack` strips sensitive request/response headers and HAR cookies, then scans the HAR and storage seed; `warnings` carry one line per finding (file, entry, field, method, origin + path; token-like path segments shown as `…`), never values; `PackResult.secrets` has the structured report; a HAR that isn't JSON → `invalid-seed`.
- **Fonts:** Roboto and Inter variable woff2 (OFL-1.1, from `@fontsource-variable` 5.3.0) copied to `dist/__tapframe/fonts/` with their licences.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm test --force`, `pnpm build`, `prettier --check .`, `pnpm size`; unit tests also on Node 20.20.2; Playwright in Chromium, Firefox and WebKit (full run, two repeats, then a final run on a fresh build; WebKit isolation suite 3 more repeats); 2 mutation checks.

**Test results:**

| Suite                          | Result                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| runtime unit                   | 200/200 (+50: client.js, idb-names, session.js binding), Node 22 and 20                                               |
| core                           | 156/156 (+54: secrets, pack SEC-R3), Node 22 and 20                                                                   |
| schema                         | 184/184 (+1: `app.started.appBootMs`)                                                                                 |
| devices                        | 36/36                                                                                                                 |
| E2E (17 tests × 3 browsers)    | 51/51 per run, 102/102 over 2 repeats; the WebKit live-cookie test is still the expected failure on Windows (SEC-R10) |
| size                           | runtime.js + sw.js 20.07 kB / 30 kB; client.js 4.43 kB / 15 kB                                                        |
| lint, typecheck, build, format | ✔                                                                                                                     |

**Security verification:**

| Check                                         | How                                                                                                                                              | Result       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| Demo B can't read demo A's storage            | E2E: A writes localStorage, sessionStorage, a cookie and an IndexedDB value; B reads through the same APIs and the `Document.prototype` accessor | ✔ 3 browsers |
| Cookies never reach the real jar              | E2E: `context.cookies('http://localhost:4281')` is empty after the app set a cookie                                                              | ✔ 3 browsers |
| No IndexedDB data left after a demo goes away | E2E: A's iframe removed → A's database deleted (seen from a fresh realm)                                                                         | ✔ 3 browsers |
| Crashed-page backstop                         | E2E: a database of a session with no page is deleted at the next runtime start; the open demo's database is kept                                 | ✔ 3 browsers |
| Limitation stays true                         | E2E: B reads A's in-memory data via `parent.frames`, and a worker sees every session's database names (documented, not a boundary)               | ✔ 3 browsers |
| Headers removed before packing                | Unit: the packed HAR contains none of the Authorization/Cookie/Set-Cookie/API-key values or header names                                         | ✔            |
| Secrets detected, values never shown          | Unit: 10 kinds found across URL, query, headers, form body, JSON and base64 bodies, storage seed; no planted value in any finding or warning     | ✔            |
| Mutation: isolation removed                   | client.js without storage isolation → 4 E2E isolation tests fail                                                                                 | ✔ caught     |
| Mutation: `authorization` not stripped        | → 5 SEC-R3 unit tests fail                                                                                                                       | ✔ caught     |

**Bugs found and fixed:**

- **Cross-demo boot data in WebKit (since M1.3):** two demos on one page often got the **same** `session.js`, so demo B ran with demo A's session id, manifest and storage seed (5 of 6 runs). Cause: WebKit reuses one response for the same URL across frames loading at once, even with `no-store`; files were fine because they are looked up per request. Fix: the worker binds the tag in app HTML to `?s=<sessionId>` (SEC-C23). The M1.3 two-demo test now also checks the boot data.
- **IndexedDB not deleted when an iframe is removed:** requests made in `pagehide` by a page being torn down were dropped. The worker now deletes the session's databases on `session.ended`.
- **Spec and DECISIONS corruption from M1.3:** a text replacement had inserted an older copy of each file's beginning (~250 lines in the spec). Repaired; see DECISIONS "Doc repair".

**Remaining issues / limitations:**

- **SEC-R1 residual (accepted for Phase 1):** a demo that deliberately bypasses client.js can still reach another **open** demo's data on the shared origin. Real protection needs one origin per project before hosted deployment.
- **SEC-R3 residual:** detection is pattern-based (unknown token formats and personal data like names or emails aren't flagged); warnings don't fail the build. The CLI prints them in M1.10 (exit 2 for `invalid-seed`); `tapframe record` and docs in M3.
- **SEC-R10 unchanged:** Playwright's WebKit on Windows ignores `credentials: 'omit'`; the test stays an expected failure.
- **Real Safari/iOS untested (D9).** WebKit results here are Playwright WebKit on Windows only and are not a Safari compatibility claim.
- Flutter pointer conversion is M2.5; the default sample photo (`/__tapframe/samples/`) arrives with the camera shim (M1.9); size-limit in CI is M1.6.

**Approval:** ☑ approved 2026-11-21 ("storage isolation, secret sanitization, browser compatibility improvements and regression tests look good").

**Commits:** M1.3 and M1.4 committed separately on 2026-11-21 (each state verified on its own before committing: M1.3 reproduces its reported results, 21/21 E2E; M1.4 51/51 E2E). The lockfile was regenerated per milestone, which dropped orphan `jsdom@30` entries left by a first install attempt.

---

## M1.3: runtime assembly (2026-11-20)

**Status:** ☑ done, approved 2026-11-21 with the security decisions SEC-R1 and SEC-R3 (done in M1.4).

**Requirement:** Spec › Runtime origin (session flow steps 1–8, service worker, routing, session.js, HTML CSP, HAR replay, cleanup > 2 h), error codes `sw-unavailable`, `integrity`, `unsupported-format`, plus the carry-ins: explicit `clients.claim()` step (S3-claim), per-phase first-load timing hooks (decision 6), `size-limit` for runtime + sw as soon as it builds. ROADMAP acceptance: a hand-packed `.tapframe` loads and renders `app/index.html` in the iframe; a tampered file posts `integrity`; a repeat visit is controlled in Firefox; `pnpm size` checks the runtime budget. The user also asked for this to be as secure as possible, since demos may show company or user data.

**Plan:** keep `runtime.js` and `sw.js` thin glue over pure, unit-tested modules; add browser unpack (same rules as core); build with tsup as minified IIFEs; prove it end to end with Playwright in 3 browsers, with security checks as tests; record every control and open risk in SECURITY.md.

**Files affected:**

- `packages/runtime`: `src/runtime.ts`, `src/sw.ts`, `public/runtime.html`, `src/lib/{unpack,messages,session-files}.ts` (+ tests), `tsup.config.ts`, `tsconfig.json` + `tsconfig.sw.json` (WebWorker types), `vitest.config.ts`, `playwright.config.ts`, `e2e/{fixtures.ts,global-setup.ts,server.mjs,host.html,smoke.spec.ts}`, `package.json` (build/e2e/size scripts, size budget, deps)
- `packages/schema`: `src/mini.ts` (+ test), `src/constants.ts`, `SessionId` in `bridge.ts` (+ tests), namespace zod imports, `./mini` export, `sideEffects: false`
- `packages/core`: `zip.ts` exports (first entry, size constants, path safety, errors), duplicate-entry check in `unpack` (+ test)
- Spec (session.js `timings`, worker store rules, runtime page CSP, events vs replies, zod/mini, `sessionId` format), `.gitignore`, SECURITY.md, DECISIONS.md

**Changes made:**

- **runtime.js:** registers `sw.js`, waits for control, then the claim step, then one reload, then `sw-unavailable`; asks the worker to clean up; posts `runtime.ready` (no data). Accepts one `runtime.load` from the parent/opener only, validates it, unpacks (`readZip` limits, path safety, `ManifestMini`, sha256 both ways), transfers the files to the worker, posts `runtime.loaded` to the loader's origin only, then `location.replace` to `/app<startPath>?__s=`. Performance marks `tapframe:unzip-hash` and `tapframe:cache-write`.
- **sw.js:** session store (see SECURITY.md SEC-C11), session map and records persisted in `tapframe-meta` with serialized updates, cleanup of expired and orphan caches, routing via `routeRequest`, `session.js` with `timings`, app HTML with the per-policy CSP, HAR replay in order, pure live mode with `credentials: 'omit'`/`no-referrer`/`no-store`, 503 + `network.miss` (origin + path only).
- **Size:** classic zod made runtime.js 461 KB; namespace imports + `zod/mini` brought runtime.js + sw.js to 19.6 kB gz (budget 30 kB); the budget fails at 10 kB (checked).

**Tests performed:** `pnpm lint`, `pnpm typecheck` (DOM and WebWorker configs), `pnpm test --force`, `pnpm build`, `prettier --check .`, `pnpm size`, Playwright smoke in Chromium, Firefox and WebKit (full run, then every test twice), unit tests on Node 20.20.2, and two mutation checks.

**Test results:**

| Suite                          | Result                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| runtime unit                   | 150/150 (Node 22 and 20)                                                                                                            |
| schema                         | 183/183 (+47: mini agreement, SessionId)                                                                                            |
| core                           | 102/102 (Node 22 and 20)                                                                                                            |
| devices                        | 36/36                                                                                                                               |
| E2E smoke                      | 21/21 per run in 3 browsers, stable over 2 repeats (42/42); the WebKit live-cookie test is an expected failure on Windows (SEC-R10) |
| size                           | 19.58 kB gz / 30 kB                                                                                                                 |
| lint, typecheck, build, format | ✔                                                                                                                                   |

E2E coverage: load + render from the session cache, storage seed and timings in `session.js`, SPA fallback, 404s, internal keys unreachable, seed files; HAR replay in order with ignoreParams; 503 miss + `network.miss` without the query; unlisted origin blocked by CSP (`connect-src` violation); a listed live host is still replayed (not fetched) in replay-only; a demo page can't create sessions (`forbidden`); live mode fetches fresh, sends no cookie and no referrer, and HAR origins are blocked; a tampered file → `integrity`; two demos on one page keep their own files; three repeat visits controlled (Firefox claim step).

Mutation checks: (1) with `credentials: 'include'` in the worker the live test fails (cookie `visitor=secret` reaches the API), so the test really guards the leak; (2) a size limit of 10 kB makes `pnpm size` exit 1.

**Bugs found and fixed:**

- Race: two demos starting together → one runtime's cleanup deleted the other's half-written session cache → that app got a 404 (Firefox, about half the runs). Cleanup now skips sessions being written; 10/10 repeats pass.
- WebKit on Windows sends cookies despite `credentials: 'omit'`; shown to be a browser bug (also on a plain page), logged as SEC-R10.

**Remaining issues:**

- Security decisions needed: SEC-R1 (isolate `indexedDB`/`document.cookie` per session in client.js, and per-tenant origins later) and SEC-R3 (strip secrets from HAR/storage seed at build time).
- `/__tapframe/client.js`, fonts and samples aren't in the runtime build yet (M1.4 and later); the smoke app doesn't load client.js.
- size-limit runs locally; CI wiring is M1.6.
- Real Safari/iOS untested (D9).

**Approval:** ☑ approved 2026-11-21 ("test coverage, runtime optimization, browser compatibility and security improvements look good").

---

## M1.2: runtime pure modules (2026-11-20)

**Status:** ☑ done, approved 2026-11-20.

**Requirement:** Spec › Runtime origin › Service worker (session mapping, routing table, HTML CSP, HAR replay) and Unit tests › `runtime`, plus C1 (CSP `connect-src` includes HAR origins and `liveHosts`) and C3 (`ignoreParams`). ROADMAP acceptance: unit tests for every routing-table row, ignoreParams, POST body hash, replay order, 503 miss body, CSP includes HAR origins.

**Plan:** pure, dependency-free modules that `sw.js` (M1.3) calls, so the worker itself stays thin glue around Cache Storage and `fetch`. Browser APIs only (URL, TextEncoder, atob, `crypto.subtle`), which Node 20+ also has, so the tests run the same code.

**Files affected:** `packages/runtime/src/lib/{har,routing,session-map,csp}.ts` + 4 test files, `src/index.ts`, `package.json` (`@tapframe/schema` for types, real `vitest run`), `tsconfig.json` (DOM lib).

**Changes made:**

- **har.ts:** `normalizeUrl` (drop ignoreParams, sort by name then value, drop fragment, origin normalized), `harKey` (method uppercased, body sha256 for POST/PUT/PATCH), `sha256Hex` (`crypto.subtle`), `indexHar` (HAR 1.2 → key → recorded responses in order; base64 or text bodies; header clean-up; null-body statuses; unreplayable/malformed entries skipped), `takeReplay` (in order, then the last repeats, per key), `decideMiss`/`isLiveHost` (replay-only → miss; otherwise live only for listed hosts), `harOrigins` (unique http(s) origins, sorted), `MISS_BODY`.
- **routing.ts:** `routeRequest(req, runtimeOrigin, hasSession)` → `runtime-asset | runtime-html | session-js | seed-file | app (+ fallbackKey) | network | har | not-found`; `appCacheKey` / `seedFileCacheKey` for the writer side, so written and looked-up keys always agree (spaces, Unicode).
- **session-map.ts:** `resolveSession` (navigation `__s` → `resultingClientId`; subresource → `clientId`; only known sessions; returns a new map + `changed` flag to persist), `pruneSessionMap`, `parseSessionMap`/`serializeSessionMap` (malformed → empty), `expiredSessions` (> 2 h) for M1.3's cleanup.
- **csp.ts:** `buildCsp(harOrigins, liveHosts)` = the spec policy with `connect-src 'self' <harOrigins> <liveHosts>`, de-duplicated; `isSource` drops anything that isn't a host source.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm test --force`, `pnpm build`, `prettier --check .`; runtime tests also on Node 20.20.2.

**Test results:** runtime 98/98 (Node 22 and 20); core 101, schema 125, devices 36; lint, typecheck, build, format ✔.

| Area          | Covered                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routing table | each runtime file and prefix (with/without session), session.js, seed files, app subresource (404 on miss), app navigation and `Accept: text/html` fallback, cross-origin image/font/style → network, other cross-origin (GET fetch, script, POST image, PUT) → HAR; no session: navigation → runtime.html, everything else 404; same-origin outside the table → 404; dot segments can't escape `/app/`; written cache keys = looked-up keys |
| HAR           | param sorting, default + custom ignoreParams, encoding/port equivalence, body hash only for POST/PUT/PATCH, empty-body digest, ordered replay then last repeats, per-key counters, POST matched by body, headers kept/dropped, base64 bodies, null-body statuses, skipped entries, malformed HAR                                                                                                                                             |
| Miss policy   | 503 body, replay-only always misses, replay-then-live / live only for listed hosts, host / host:port / origin / case matching, no suffix confusion (`evilapi.test`)                                                                                                                                                                                                                                                                          |
| Session map   | navigation mapping, subresource lookup, two sessions side by side, no-op re-mapping, missing/forged `__s`, missing `resultingClientId`, deleted session, immutability, JSON round trip, malformed input, pruning, 2 h expiry boundary                                                                                                                                                                                                        |
| CSP           | exact spec string, HAR origins + live hosts in `connect-src` (C1), de-duplication, injection attempts dropped, no `'unsafe-eval'`                                                                                                                                                                                                                                                                                                            |

**Remaining issues:** M1.2-a…d decided (see DECISIONS.md). Applied with the approval: `live` now ignores the HAR (`planRequest`, `usesHar` replace `decideMiss`), and `connectSources` narrows the CSP per policy; runtime tests 102/102. The `network.miss` message to the client (C11) and the actual `Response` construction are worker glue for M1.3.

**Approval:** ☑ approved 2026-11-20 with decisions a–d.

---

## M1.1 follow-ups: config unknown keys, zip-bomb limits (2026-11-20)

**Status:** ☑ done, tests pass. Requested with the M1.1 approval; committed before starting M1.2.

**Requirement:** (1) Unknown config keys reported as warnings with a "did you mean" suggestion, including nested objects; no schema change. (2) Zip-bomb protection in core as a pure, reusable check for the runtime: ≤ 20,000 entries, ≤ 100 MB per entry, ≤ 200 MB total, checked on declared sizes before decompressing and on actual bytes while decompressing; declared ≠ actual → `integrity`. Also M1.1-d: the defaults notice line.

**Files affected:** `packages/core/src/zip.ts` (new) + `zip.test.ts`, `errors.ts` (shared `integrityError` / `unsupportedFormat`), `pack.ts` (`unpack` uses `readZip`), `config.ts` + test, `index.ts`, `package.json` (`./zip` export, second tsup entry, `zod@4.6.7`), spec File layout, DECISIONS, ROADMAP (M1.3, M1.7).

**Changes made:**

- `readZipDirectory(data, limits?)`: parses the end-of-central-directory record and the central directory and checks count, per-entry and total declared sizes without decompressing. Rejects encryption, methods other than stored/DEFLATE, and ZIP64 size markers.
- `readZip(data, limits?)`: per entry, the stored size must equal the declared size; DEFLATE goes through fflate's streaming `Inflate` in 64 KB chunks into a buffer of the declared size and throws at the first byte past it, so a lying header can't allocate more than the checked limit. Fewer bytes than declared → `integrity`; a damaged stream → `integrity`.
- `@tapframe/core/zip` is a separate entry: `zip.ts` imports only fflate and `errors.ts` (which imports nothing); the built `dist/zip.js` and its chunk contain no `node:` imports.
- `parseConfig` now returns `{ config, warnings }`; `loadConfig` adds `warnings`. Known keys are read from the zod `Config` shape (unwrapping optional/default/prefault, recursing into `shims` record values; free-form `options` maps are skipped). Suggestion = closest known key within 2 edits (adjacent swap counts as 1, case-insensitive). `CONFIG_DEFAULTS_NOTICE` holds the exact M1.1-d line for the CLI (M1.7) to print.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm test --force`, `pnpm build`, `prettier --check .`; core tests on Node 20.20.2.

**Test results:** core 101/101 (Node 22 and 20), schema 125/125, devices 36/36; lint, typecheck, build, format ✔. New tests: 20,001 entries; entry declared > 100 MB; three entries declared 70 MB each (> 200 MB total); ZIP64 marker; header declaring fewer bytes (passes the declared check, caught while decompressing) and more bytes; lying stored entry; actual-byte limits with small custom limits; damaged DEFLATE stream; not a zip / empty / encrypted → `unsupported-format`; `unpack` of a real .tapframe with a lying header → `integrity`; import purity of the zip module. Config: no warnings for a full valid config; typo at top level with suggestion while the rest still parses; typos in `seed`, `session`, `statusBar`, `flutter`, a `shims` entry, and a case difference; no suggestion when nothing is close; shim `options` not checked; warnings returned by `loadConfig`; notice text.

**Remaining issues:** none. The CLI printing of the notice and warnings is in M1.7's acceptance; the runtime's use of `@tapframe/core/zip` is in M1.3's.

**Approval:** covered by the M1.1 approval (requested fixes).

---

## M1.1: `@tapframe/core` (2026-11-20)

**Status:** ☑ done, approved 2026-11-20.

**Requirement:** Spec › File layout, Build pipeline steps 1, 3, 6 and 8, Unit tests › `core`. ROADMAP acceptance: byte-identical round trip; `manifest.json` is entry 0; `..`, absolute paths and symlinks rejected; > 50 MB rejected, > 10 MB warns; `injectClient` puts the two scripts first, in order, and is idempotent; the workspace copy honours the exclude list and never writes outside `.tapframe/`.

**Plan:** node-only library with small modules: errors, path safety, folder reader, pack/unpack, config loader, workspace helper, client injection. fflate for zip (spec tooling row), `node:crypto` for sha256, `@tapframe/schema` for `Manifest`, `Config` and the new `Hashes`. The runtime does its own browser-side unpack in M1.3.

**Files affected:**

- `packages/core/package.json`: build script, exports, deps `@tapframe/schema` and `fflate@0.8.3`
- `packages/core/src/`: `errors.ts`, `paths.ts`, `files.ts`, `pack.ts`, `config.ts`, `workspace.ts`, `inject.ts`, `index.ts`, `test-helpers.ts`, plus 5 test files
- `packages/schema/src/manifest.ts` (+ test): `Hashes` schema
- Spec › File layout: `hashes.json` shape and the 50 MB scope (marked "to confirm")
- `pnpm-lock.yaml`

**Changes made:**

- `pack({ manifest, files })`: validates the manifest (applies defaults), checks every path, requires `app/index.html`, refuses `manifest.json`/`hashes.json` as inputs. Zip order: `manifest.json`, files sorted, `hashes.json`. Entry times come from `manifest.createdAt`, so builds are reproducible. Throws `too-large` over 50 MB and returns a warning over 10 MB.
- `unpack(data)`: size check, first local header must be `manifest.json`, path safety, manifest format 1, `hashes.json` via `Hashes`, then every file hashed both ways (missing hash, extra hash, mismatch → `integrity`; malformed → `unsupported-format`, the same codes as the runtime).
- `readDirFiles(dir, prefix)`: sorted POSIX paths; symlinks and junctions → `symlink`.
- `assertSafePath`: rejects empty, `..`, `.`, empty segments, leading `/`, drive letters, backslashes, NUL.
- `loadConfig(projectDir)` / `parseConfig(text)`: tolerates a BOM; invalid JSON or fields → `invalid-config` with one `details` line per field path (e.g. `seed.liveHosts[0]: …`) and a fix.
- `createWorkspace({ projectDir, buildId, linkNodeModules })`: validates the build id, refuses an existing folder, copies top-level entries except the exclude list (copying the root at once fails because the workspace is inside it), links `node_modules` (junction on Windows). `removeWorkspace` deletes only `<project>/.tapframe/build-*` and unlinks the junction first.
- `injectClient(webDir)` / `injectClientHtml(html)`: inserts the two tags right after `<head>` (after `<meta charset>` when that comes first), falls back to after `<html>`/doctype; strips existing copies first, so it's idempotent.
- `CoreError { code, message, fix, details }` for the CLI to map to exit codes.

**Tests performed:** `pnpm lint`, `pnpm typecheck`, `pnpm test --force` (twice), `pnpm build`, `prettier --check .`; core tests also run on Node 20.20.2.

**Test results:**

| Suite                          | Result                              |
| ------------------------------ | ----------------------------------- |
| core                           | 75/75 (Node 22.18 and Node 20.20.2) |
| schema                         | 125/125 (+6 for `Hashes`)           |
| devices                        | 36/36                               |
| lint, typecheck, build, format | ✔                                   |

Coverage of the acceptance list: round trip byte-identical and deterministic re-pack; entry order; hashes cover every entry, including `manifest.json`; tampered file, tampered manifest, extra file, orphan hash → `integrity`; wrong first entry, not a zip, format 2, missing entry/hashes, bad `hashes.json` → `unsupported-format`; 12 unsafe path forms; symlink/junction rejected; 10 MB warning and 50 MB rejection (pack and unpack); workspace excludes, nested `src/build` kept, real project unchanged after a write in the workspace, junction removed without touching the real `node_modules`, 5 unsafe build ids, 5 refused delete targets; `injectClient` order, charset placement, no `<head>`, `<header>` not mistaken for `<head>`, idempotent, misplaced copy moved.

**Remaining issues:**

- M1.1-a…d approved as implemented (d adds a one-line notice; see the follow-up entry).
- Unknown config keys (e.g. a typo `devcie`) are silently dropped because the spec's `Config` is a plain `z.object`. Making it strict would be a contract change; not done.
- `unpack` doesn't cap total uncompressed size (zip bomb). It runs only on files the CLI built itself; the runtime unpack (M1.3) is where untrusted files arrive.
- A flaky timeout in the 50 MB test under parallel Turbo load was fixed with a 30 s test timeout.

**Approval:** ☑ approved 2026-11-20. Follow-ups requested: unknown-key warnings and zip-bomb limits (next entry).

---

## Milestone 0 acceptance (2026-11-20)

Spec: "CI is green, the schema tests pass, and the spike results are written down."

| Criterion                  | Result                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI green                   | ✔ locally: the `ci.yml` steps pass (install, lint, typecheck, test, build, format). Remote run pending a GitHub remote (D4); per instruction this doesn't block |
| Schema tests pass          | ✔ 119/119 (plus 36/36 devices)                                                                                                                                  |
| Spike results written down | ✔ Spike 3 and Spike 1 results are in the spec                                                                                                                   |

**Approval:** ☑ Milestone 0 accepted 2026-11-20 (remote CI pending D4). Decisions approved the same day and logged in DECISIONS.md: S3-claim, S1-node, S1-runtime, the reply convention (match only on `replyTo`), look-font aliases (client.js responsibility 10) and the first-load measurement definition. All six are written in the spec.

**Housekeeping:** `.gitignore` checked (no `node_modules`, `dist`, `.turbo`, `.tapframe`, build output or logs in the commit), Milestone 0 committed on `main`. No GitHub remote was given, so nothing was pushed and D4 stays open. M1 carry-ins (R2 test in the metro wrapper, early `size-limit`, `replyTo` and font unit tests, first-load breakdown) are folded into the M1 rows in ROADMAP.md.

---

## M0.8: Spike 1, Expo build in a temp workspace (2026-11-20)

**Status:** ☑ go. Two adapter findings need approval.

**Requirement:** Spec › Spikes › Spike 1 (with C17: throwaway app; R2: prove a single React copy; R3: Windows junction).

**Plan:** create a throwaway Expo app (SDK 58, default template with expo-router) and add `expo-haptics`. A script mirrors build pipeline steps 3–6 and Expo build steps 1–6: workspace copy plus junction, `app.json` override, metro wrapper with shim map, export, verify. Build twice: without and with the R2 fix, with a second React copy placed next to the dummy shim. Serve the output under `/app/` with an index fallback and check home, haptics and a deep link in 3 browsers, then the same under the spec CSP. Check the real project is untouched and that cleanup is safe with the junction. Run the font override test.

**Files affected:** none in the repo (spike code in the session scratchpad: `spike1/build.mjs`, `serve-check*.mjs`, `fonts.mjs`, `csp-header-check.mjs`, `cli-assets/`). Spec › Spike 1 › Result written.

**Results:** see the spec. Everything passes. The R2 fix is proven (2 React copies → 1). Expo needs no `'unsafe-eval'`. Default-template JS is 512 KB gzip. Named system fonts can be overridden in all browsers; `system-ui` only in WebKit.

**Tests performed:** 3 exports; 3-browser runtime checks with and without CSP; CSP header verification; project-untouched check; junction-safe `rmSync` check; font widths in 3 browsers.

**Remaining issues:**

- Approve S1-node (check Node against `expo`'s `engines`) and S1-runtime (resolve `@expo/metro-runtime` from the project).
- First-load time: measure properly in M1 with the real runtime (cold WebKit loads hit 7.6 s once).
- M1.1 must include a unit test that workspace cleanup removes the junction without following it.

**Approval:** ☑ accepted with Milestone 0 (2026-11-20)

---

## M0.7: Spike 3, service worker in a cross-origin iframe (2026-11-20)

**Status:** ☑ go. One required runtime change found; it needs approval.

**Requirement:** Spec › Spikes › Spike 3.

**Plan:** a throwaway mini runtime following spec Session flow steps 2–7 (register the worker, handshake, transfer files to the worker, Cache Storage per session, `location.replace` into `/app/`, a worker that maps sessions by client id and serves `/app/**` with SPA fallback). Run it under Playwright in 3 browsers × ephemeral/persistent profiles × {same-site iframe, cross-site iframe, new-tab fallback}, then repeat-visit runs, then installed Chrome and Edge.

**Files affected:** none in the repo (spike code lives in the session scratchpad: `server.mjs`, `host/`, `runtime/`, `run.mjs`, `repeat.mjs`, `debug-ff*.mjs`). Spec › Spike 3 › Result written.

**Results:** see the table in the spec. Everything passes in Chromium, Chrome, Edge and WebKit. Firefox passes on first visits, but **every repeat visit fails** (the page isn't controlled, and a reload doesn't help). Fix: the runtime asks the active worker to `clients.claim()`. With it, Firefox passes every repeat visit in the iframe and the new tab.

**Tests performed:** an 18-run matrix; repeat visits ×5 per browser before and after the fix; installed Chrome 157 / Edge 157 repeat runs; Firefox isolation runs (fresh context vs. after a previous visit).

**Remaining issues:**

- Approve the explicit-claim change to Session flow step 2 (needed by M1.3).
- Untested: real Safari macOS/iOS (D9), desktop Firefox outside Playwright, real private-mode windows, HTTPS domains (not built yet).
- Playwright for E2E: version 1.65.1 used here; it will be pinned in the workspace in M1.13.

**Approval:** ☑ accepted with Milestone 0 (2026-11-20)

---

## M0.6: `ci.yml` (2026-11-20)

**Status:** ☑ done locally, CI pending remote (D4)

**Requirement:** Spec › Testing and CI › `ci.yml`, plus R3 (windows-latest job).
**Files affected:** `.github/workflows/ci.yml`.
**Changes made:** on every push and PR, a matrix of `ubuntu-latest` and `windows-latest`, Node 20, pnpm from `packageManager`, then: install (frozen lockfile) → lint → typecheck → test → build → format check. The size-limit step is added in M1.6.
**Tests performed:** the same steps run locally in the same order.
**Test results:** install ✔, lint 11/11 ✔, typecheck 12/12 ✔, test 12/12 ✔, build 2/2 ✔. The format check first failed on 5 new unformatted files (so it works); ✔ after `pnpm format`.
**Remaining issues:** no GitHub remote yet; local machine runs Node 22, so Node 20 is only exercised once CI runs.
**Approval:** ☑ accepted with Milestone 0 (2026-11-20)

---

## M0.5: `apps/playground` (2026-11-20)

**Status:** ☑ done

**Requirement:** Spec › Milestone 0: static page that loads the player from the local build (C17: shows a notice until M1).
**Files affected:** `apps/playground/index.html`, `apps/playground/package.json` (`@tapframe/playground`, private); placeholder removed.
**Changes made:** a page with `<tap-frame runtime-origin="http://localhost:4281">`; `?src=` picks the demo file (default `demo.tapframe`); loads `./player.js` (which `tapframe preview` will serve next to the page in M1); shows a "player isn't built yet" notice when the script is missing or the element isn't defined.
**Tests performed:** loaded in Chromium via Playwright, with a screenshot.
**Test results:** notice visible ✔; `src` set from the query ✔; `runtime-origin` = `http://localhost:4281` ✔.
**Remaining issues:** none. The `__testSessionMs` and two-player setup arrive with the M1 E2E work.
**Approval:** ☑ accepted with Milestone 0 (2026-11-20)

---

## M0.4: `@tapframe/devices` (2026-11-20)

**Status:** ☑ done

**Requirement:** Spec › Device presets and Milestone 0: `devices.json` with 4 presets and frame geometry (C14); generic frame SVGs.
**Files affected:** `packages/devices/devices.json`, `src/index.ts`, `src/index.test.ts`, `package.json` (exports `.` and `./devices.json`, build script, depends on `@tapframe/schema`).
**Changes made:**

- 4 presets with the spec's sizes and gesture navigation. Frame geometry is my design choice: 10–14 px bezels; the iPhone SE preset has 90 px top and bottom bezels.
- `renderFrameSvg(preset, color)` draws one generic frame from the geometry, coloured `var(--tapframe-frame-color, <colour>)`.
- `FRAME_COLORS` (black/silver/blue) and `DEFAULT_DEVICE`.

**Tests performed:** 36 unit tests; a screenshot of all 12 frame/colour combinations plus the CSS override.
**Test results:**

- 36/36 ✔. They check: the JSON validates against the schema; exactly the 4 spec presets; values match the spec table; the screen fits centred inside the frame; SVGs are frame-sized with the screen at the offset; no text, images, links or brand names in any SVG.
- Screenshot reviewed: generic shapes, distinct colours, CSS override works.

**Remaining issues:** none.
**Approval:** ☑ accepted with Milestone 0 (2026-11-20)

---

## M0.3: `@tapframe/schema` (2026-11-20)

**Status:** ☑ done

**Requirement:** Spec › Shared contracts (manifest, config, bridge messages, device presets) and Milestone 0 task 3: schemas with unit tests, including the approved contract fixes (C2–C4, C7, C10, C11, C14–C16) and D8 (zod 4, `.prefault({})`, nested-default tests).

**Plan:** one module per contract → explicit per-type envelope schemas → tests for valid input, invalid input and defaults → tsup ESM + CJS + d.ts build → smoke-test the built package.

**Files affected**

- `packages/schema/src/manifest.ts`: `Manifest`, `SeedStorage`, `PlatformLook`, `StatusBarStyle`, `NetworkPolicy`, `DEFAULT_IGNORE_PARAMS`
- `packages/schema/src/config.ts`: `Config`
- `packages/schema/src/devices.ts`: `DevicePreset`, `Devices` (with frame geometry, C14)
- `packages/schema/src/bridge.ts`: `Envelope<T,P>`, `MessagePayloads` (19 types), `ReplyPayloads` (4), `BridgeMessage`, `BridgeReply`, `parseBridgeData()`, `TIMEOUT_REPLIES`, `REPLY_TIMEOUT_MS`, `NetworkMissMessage` (C11)
- `packages/schema/src/index.ts`, `fixtures.test-helpers.ts`, 4 × `*.test.ts`
- `packages/schema/package.json`: `exports` (ESM/CJS + types), `build` script, `zod` dependency
- Root `package.json`: `tsup` dev dependency
- Spec: `createdAt` → `z.iso.datetime()` (zod 4); reply envelope convention and per-type timeout replies written into Bridge messages

**Changes made**

- Every object default in the spec uses `.prefault({})`, so a missing `seed`, `session` or `flutter` still gets its inner defaults.
- Manifest: `exclude`, `seed.ignoreParams` added; `fonts` and `session.resetOnReload` removed. Config: `seed.ignoreParams`, `poster`, `flutter.wasm`, int 1–60 `maxMinutes`.
- Bridge: requests/events and replies are validated by two discriminated unions. `parseBridgeData()` returns `null` for anything that isn't a valid Tapframe envelope (callers still check `event.source`/`event.origin`).

**Spec clarifications made in this task (please confirm)**

- Reply envelopes: same `type` as the request, own `id`, `replyTo` = the request's `id`. The spec only said "replies reuse it".
- Timeout replies: `share.open` → dismissed, `purchase.sheet` → cancelled, `biometric.prompt` → `success: false`, `camera.capture` → `ok: true` (its only possible value).

**Dependencies added**

| Package | Version | Where                | Reason                                   |
| ------- | ------- | -------------------- | ---------------------------------------- |
| zod     | 4.6.7   | schema (runtime dep) | Spec: single source for contracts (D8)   |
| tsup    | 8.5.1   | root dev             | Spec's library bundler; v9 needs Node 22 |

**Tests performed:** `pnpm --filter @tapframe/schema build|typecheck|test`; ESM `import` and CJS `require` of the built package; root `pnpm lint`, `typecheck`, `test`, `build`, `format:check`.

**Test results**

- 119 / 119 tests pass (4 files). They cover a valid manifest; 19 invalid-field cases; 8 missing required fields; nested defaults (empty, partial, overridden); default arrays not shared between parses; config defaults, invalid cases and error field path; device presets; every one of the 19 message types valid and invalid; envelope errors; all reply values and timeout replies; `parseBridgeData` on junk input; `network.miss`.
- Typecheck ✔ (the first version failed on generic mapped types and was rewritten with explicit per-type schemas). Build ✔ (ESM 7.2 KB, CJS 10.4 KB, d.ts). ESM and CJS smoke tests ✔.
- Root lint / typecheck / test: 11/11 ✔; format ✔.

**Remaining issues:** confirm the two spec clarifications above.

**Approval:** ☑ accepted with Milestone 0 (2026-11-20)

---

## M0.1: Monorepo scaffold (2026-11-20)

**Status:** ☑ approved (2026-11-20)

**Requirement:** Spec › Milestones › Milestone 0, task 1: create the monorepo per the repo layout, with pnpm, Turborepo, a TypeScript base config, ESLint, Prettier and lint-staged.

**Plan:** root config → 11 placeholder packages → placeholder folders for later milestones → install → run lint/typecheck/test → negative check → format check.

**Files affected**

- Root: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.gitattributes`, `pnpm-lock.yaml`
- `packages/{schema,core,cli,adapter-expo,adapter-flutter,shims-react-native,bridge-client,runtime,player,devices,react}/`: `package.json`, `tsconfig.json`, `src/index.ts` (contains only `export {};`)
- `.gitkeep` in `dart/tapframe_shims`, `dart/tapframe_flutter`, `apps/playground`, `fixtures/expo-basic`, `fixtures/flutter-basic`, `fixtures/next-basic`

**Changes made**

- pnpm 10 workspace (`packageManager: pnpm@10.30.3`; corepack needs an exact version), `pnpm.onlyBuiltDependencies: [esbuild]`, `pnpm.ignoredBuiltDependencies: [simple-git-hooks]` (its install script is replaced by the `prepare` script).
- Turborepo pipelines `build`, `test`, `typecheck`, `lint`, `size`.
- TypeScript 5.9.3, `strict` + `noUncheckedIndexedAccess`.
- ESLint 10 flat config + typescript-eslint + eslint-config-prettier; Prettier (single quotes, width 100, LF); the spec file is excluded from formatting.
- Pre-commit hook: simple-git-hooks → lint-staged.
- All packages `private: true`, `engines.node >=20`. The root (dev tooling only) uses `>=20.19`, which ESLint 10 requires.
- Not created (scope rules): `apps/dashboard`, `wordpress/` (not built yet), `apps/docs` ("later").

**Dependencies added (root dev only)**

| Package                | Version         | Reason                                             |
| ---------------------- | --------------- | -------------------------------------------------- |
| turbo                  | 2.11.13         | Task runner named in the spec                      |
| typescript             | 5.9.3           | Spec says TS 5.x (7.0 is the newest)               |
| eslint, @eslint/js     | 10.15.0, 10.0.1 | Linting; ESLint 9 is end of life                   |
| typescript-eslint      | 8.73.0          | TypeScript lint rules                              |
| eslint-config-prettier | 10.1.8          | Turns off ESLint rules that conflict with Prettier |
| prettier               | 3.10.1          | Formatting                                         |
| lint-staged            | 16.4.0          | Pre-commit checks (D3); v17 needs Node 22          |
| simple-git-hooks       | 2.14.0          | Installs the git hook (D3)                         |
| vitest                 | 4.1.12          | Unit tests; v5 needs Node 22                       |
| @types/node            | 20.19.43        | Node 20 types (spec minimum)                       |

**Tests performed**

1. Clean `pnpm install`
2. `pnpm lint`, `pnpm typecheck`, `pnpm test`
3. Negative check: a temporary file with a type error and an unused variable
4. `pnpm format:check`

**Test results**

1. Install succeeds with no warnings (a first-install warning about build scripts went away after a clean reinstall)
2. lint 11/11 ✔, typecheck 11/11 ✔, test 11/11 ✔ (each exit 0)
3. eslint exit 1, tsc exit 2 → errors are caught; temporary file removed
4. ✔ after `pnpm format` (docs tables reflowed)

**Remaining issues**

- No GitHub remote yet (D4); `ci.yml` is task M0.6.
- Nothing committed to git yet (repo has no commits).

**Approval:** approved 2026-11-20 ("go for next Milestone")

---

## M0.2: CLI framework decision (2026-11-20)

**Status:** ☑ done

**Requirement:** Spec › Milestone 0: pick citty or commander and write it into the spec.
**Changes made:** spec tooling row → `citty`; Milestone 0 checkbox ticked; logged as D1.
**Tests performed:** searched the spec for "commander" → no matches.
**Remaining issues:** none.
**Approval:** decided by the user (D1).
