# @tapframe/runtime (internal)

Not published to npm. The static site that runs demos: `runtime.html`, `runtime.js`, the service
worker `sw.js`, the in-app `__tapframe/client.js`, plus the look fonts (Roboto, Inter, SIL OFL with
their licence files) and a sample photo under `__tapframe/`.

The player loads `runtime.html` in a sandboxed iframe on this separate origin; the service worker
serves the unpacked `.tapframe` files from Cache Storage and generates `/__tapframe/session.js`.

- Phase 1: the CLI copies `dist/` into its `assets/runtime/` and serves it with `tapframe preview`
  (port 4281) or `tapframe serve-runtime`, with the headers from spec › Runtime origin › Hosting.
- Hosted: deploy `dist/` to its own domain (see `docs/guide/guides/deployment.md`) and point the
  player's `runtime-origin` at it. The default, `https://run.tapframe.dev`, isn't live.

```sh
pnpm --filter @tapframe/runtime build   # dist/
pnpm --filter @tapframe/runtime test
pnpm --filter @tapframe/runtime e2e
```

See spec › **Runtime origin**.
