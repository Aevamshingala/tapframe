---
title: Tapframe developer documentation
description: Start here. What Tapframe is, the five-minute path, and what each page covers.
order: 0
---

# Tapframe developer documentation

Tapframe turns an **Expo / React Native** or **Flutter** app into one `.tapframe` file, and plays
that file live inside a phone frame on any web page, with one `<script>` tag and one `<tap-frame>`
tag. Everything runs in the visitor's browser. No app servers, no emulators, no video streaming.

```sh
npm install --save-dev tapframe@beta
npx tapframe init && npx tapframe build
```

```html
<tap-frame src="/demos/my-app.tapframe" runtime-origin="https://run.yoursite.com"></tap-frame>
<script src="player.js"></script>
```

## Start here

1. [Quick start](quick-start.md): install, build your first demo, preview it, embed it.
2. [Embedding the player](guides/embedding-the-player.md) or [React and Next.js](guides/react.md):
   put the demo on your site.
3. [Deploying to production](guides/deployment.md): host the runtime and go live.

## All pages

### Getting started

| Page                                | What it covers                                                    |
| ----------------------------------- | ----------------------------------------------------------------- |
| [Introduction](introduction.md)     | What Tapframe is, the packages, how it works, what's out of scope |
| [Quick start](quick-start.md)       | Install, init, doctor, build, preview, embed; the sample apps     |
| [Project status](project-status.md) | What works, verified environments, known limitations              |

### Building demos

| Page                                            | What it covers                                                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [CLI reference](guides/cli.md)                  | Every command (`init`, `doctor`, `build`, `preview`, `serve-runtime`, `record`), flag and exit code |
| [Configuration](guides/configuration.md)        | Every field of `tapframe.config.json`                                                               |
| [Expo / React Native apps](guides/expo-apps.md) | Requirements, scan rules, the build, monorepos, demo mode                                           |
| [Flutter apps](guides/flutter-apps.md)          | Requirements, versions, the build, demo mode                                                        |
| [Shims](guides/shims.md)                        | Every simulated native feature, with options and limits                                             |
| [Demo data](guides/demo-data.md)                | Storage, sample files, recorded network (`tapframe record`), policies, secrets                      |

### Putting demos on your site

| Page                                                   | What it covers                                                               |
| ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [Embedding the player](guides/embedding-the-player.md) | `<tap-frame>` attributes, JavaScript API, events, styling, phones, errors    |
| [React and Next.js](guides/react.md)                   | `@tapframe/react`: props, callbacks, ref, App Router, Pages Router, Vite     |
| [Deploying to production](guides/deployment.md)        | Why the runtime needs its own domain; Cloudflare, Netlify, Vercel, nginx, S3 |
| [Troubleshooting](guides/troubleshooting.md)           | Symptoms, causes and fixes                                                   |

### How it works

| Page                                                 | What it covers                                                                |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| [Architecture](concepts/architecture.md)             | Build time vs run time, trust boundaries, package graph                       |
| [How a demo plays](concepts/how-a-demo-plays.md)     | Step by step from the play click to the app's first screen, restart and end   |
| [The .tapframe file format](concepts/file-format.md) | Zip layout, `manifest.json`, `hashes.json`, seeds, limits                     |
| [Bridge protocol](concepts/bridge-protocol.md)       | Every postMessage type, replies, timeouts, origin rules, the new-tab fallback |

### Reference

| Page                                    | What it covers                                           |
| --------------------------------------- | -------------------------------------------------------- |
| [Error codes](reference/error-codes.md) | CLI exit codes, internal error codes, player error codes |
| [Glossary](reference/glossary.md)       | Every term used in the docs and the CLI                  |
| [Security](security.md)                 | What's protected, rules for demo authors, residual risks |

### For Tapframe contributors

Contributor documentation for the monorepo's internals (package by package, testing, the
contribution workflow) is still being written. Until then, the sources of truth are:

- The build spec, `Tapframe — Build Spec (for the IDE).md` at the repository root.
- [`docs/DECISIONS.md`](../DECISIONS.md), [`docs/PROGRESS.md`](../PROGRESS.md),
  [`docs/ROADMAP.md`](../ROADMAP.md) and [`docs/SECURITY.md`](../SECURITY.md).
- Each package's `README.md` under `packages/`.

## Conventions used in these pages

- **Paths** are relative to your project folder for CLI pages, and to the repository root elsewhere.
- **`npx tapframe …`** assumes the CLI is installed in the project. From a clone of the repository,
  use `node packages/cli/dist/bin.js …` or `npm link`.
- **"Spec › X › Y"** points to a section of the build spec.
- **IDs** like `SEC-R1` (security risks) and `M3.3-b` (decisions) refer to entries in the files
  under `docs/`.
