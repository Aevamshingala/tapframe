# fixtures/next-basic

The Next.js App Router page for `@tapframe/react` (spec › @tapframe/react, Testing › Fixture apps).
Unlike the other fixtures it's a pnpm workspace package, so it uses the local `@tapframe/react` and
`@tapframe/player` builds (`workspace:*`).

```sh
pnpm build                 # at the repo root, once: player, runtime, CLI, @tapframe/react
pnpm demo                  # writes public/demo.tapframe
pnpm runtime               # tapframe serve-runtime on :4291 (leave running)
pnpm dev                   # http://127.0.0.1:4290
pnpm e2e                   # Playwright: next dev (:4290) and next build + start (:4292), 3 browsers
```

`/` renders `<Tapframe>` from a client component with every callback; each event is listed under
"Events". "Hide demo" unmounts it, "Stop demo" calls `stop()` through the ref. `/plain` renders
`<Tapframe>` straight from a server component.

The E2E servers run with `NEXT_TELEMETRY_DISABLED=1`; for manual runs, `pnpm exec next telemetry
disable` turns Next.js telemetry off on your machine.
