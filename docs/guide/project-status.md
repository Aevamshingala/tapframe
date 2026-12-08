---
title: Project status
description: What works today, which browsers and frameworks are verified, known limitations and measured load times.
order: 2
---

# Project status

_Snapshot: 2026-12-08, version `0.1.0-beta.0`. The live task list is in
[`docs/ROADMAP.md`](../ROADMAP.md)._

## Summary

Every feature in this guide is built and tested: the CLI (`init`, `doctor`, `build`, `preview`,
`serve-runtime`, `record`), Expo and Flutter apps (including Expo monorepos), every shim, the
`<tap-frame>` player with its mobile overlay, and `@tapframe/react`. The final acceptance test
(two sample apps playing side by side on a plain HTML page, 30 checks in Chromium, Firefox and
WebKit) passed on a fresh clone on 2026-12-08. The packages are prepared for npm as a **beta**.

## What works today

| Area                                   | State | Notes                                                                  |
| -------------------------------------- | ----- | ---------------------------------------------------------------------- |
| `tapframe init`, `doctor`              | ✅    | Detects Expo, React Native and Flutter; `doctor --json`                |
| `tapframe build` (Expo / React Native) | ✅    | Shims, seeds, secret cleaning; npm, yarn, bun and pnpm workspaces      |
| `tapframe build` (Flutter)             | ✅    | Flutter 3.22+; shims, Roboto fallback for older Flutter                |
| `tapframe preview`, `serve-runtime`    | ✅    | Local servers on 4280 / 4281, loopback only                            |
| `tapframe record`                      | ✅    | Recording proxy for `--hosts`; `--append`, `--force`                   |
| `.tapframe` file format v1             | ✅    | Hashes, path safety, size limits                                       |
| Runtime                                | ✅    | Sessions, routing, CSP, HAR replay, live mode, cleanup                 |
| Player `<tap-frame>`                   | ✅    | Frames, controls, system UI, error states, new-tab fallback            |
| Phone / tablet full-screen overlay     | ✅    | "Open demo" card on touch screens ≤ 600 px                             |
| `@tapframe/react`                      | ✅    | React 18 and 19, Next.js App Router and Pages Router                   |
| React Native shims                     | ✅    | 16 packages + `noop` (see [Shims](guides/shims.md))                    |
| Flutter shims                          | ✅    | 13 plugins                                                             |
| `tapframe_flutter` (`Tapframe.isDemo`) | ✅    | Used by path from the repository                                       |
| Hosted service, `publish` / `login`    | —     | Not available; host demos yourself ([Deploying](guides/deployment.md)) |

## Verified environments

| What     | Verified with                                                      |
| -------- | ------------------------------------------------------------------ |
| Browsers | Playwright's **Chromium, Firefox and WebKit** on Windows           |
| Expo     | SDK 58 (default template, expo-router)                             |
| Flutter  | 3.50.1 (all shims); 3.22.3 for the subset of shims that support it |
| Node     | 20.19+ for the CLI; 22.13+ for Expo SDK 58 builds                  |
| React    | 19 (automated), 18 (checked by hand)                               |

**Real Safari on macOS and iOS has not been tested.** WebKit results come from Playwright on Windows,
so no Safari / iOS compatibility is claimed yet. Test your demo on a real iPhone before launch.

## Known limitations

| Limitation                                                                                                | Reference                                                                |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Demos sharing one runtime origin are kept apart for honest apps, not against a malicious demo             | [Security](security.md#residual-risks) (SEC-R1)                          |
| Secret detection in seeds is pattern-based; unknown formats and personal data aren't flagged              | SEC-R3                                                                   |
| Flutter 3.50.1 demos are ~14 MB packed (over the 10 MB warning)                                           | Flutter's engine size                                                    |
| Flutter 3.50.1 first frame is ~4 s (goal 3 s)                                                             | See load times below                                                     |
| Flutter builds take a few minutes for a small app                                                         | [Flutter apps](guides/flutter-apps.md)                                   |
| Non-Latin text and emoji in Flutter need bundled fonts (the Noto fallback is blocked by the CSP)          | [Troubleshooting](guides/troubleshooting.md#flutter-text-shows-as-boxes) |
| On Flutter 3.22 only 5 of 13 plugin shims can be used                                                     | [Shims](guides/shims.md#flutter-plugin-map)                              |
| Expo monorepos: npm workspaces tested end to end; pnpm and yarn by unit tests                             | [Expo apps](guides/expo-apps.md#monorepos)                               |
| Pub workspaces (`resolution: workspace`) aren't supported                                                 | [Flutter apps](guides/flutter-apps.md)                                   |
| `exclude` routes have no wildcards                                                                        | [Demo data](guides/demo-data.md#excluded-routes)                         |
| Some timing-sensitive tests (haptics shake, Firefox 5 s load budget) can fail on a heavily loaded machine | Test environment only                                                    |

## Measured first-load times

Goal: play click → app ready in **3 s or less** (Chromium, local preview, cache cleared, no
throttling, median of 5 runs).

| App                       | Click → app started   | Click → first visible frame |
| ------------------------- | --------------------- | --------------------------- |
| Expo fixture              | under 3 s (test gate) | same                        |
| Small Flutter app, 3.22.3 | 1.6–2.0 s             | 2.2–2.8 s                   |
| Small Flutter app, 3.50.1 | 2.6 s                 | ~4.0 s                      |
