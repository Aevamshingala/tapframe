---
title: Security
description: What Tapframe protects, how a demo is isolated from your site and your visitors, the rules for demo authors, and the known residual risks. A summary of docs/SECURITY.md for developers who build and embed demos.
order: 30
---

# Security

## Summary

- **Your website is protected from the demo.** The demo runs in a sandboxed iframe on a separate
  runtime origin, so it can't read your site's cookies, storage or page.
- **Your visitors' accounts are protected.** By default a demo can't reach any real server: every
  API call is answered from the responses you recorded. Live network access is opt-in, per host.
- **Your project is protected from the build.** `tapframe build` works on a temporary copy and
  never changes your files.
- **A `.tapframe` file is public.** Anyone can download and unzip it from your page. **Never put
  real secrets or personal data in a demo.** The CLI removes the common ones and warns about
  suspicious values, but it can't catch everything.

The complete register, with every control (SEC-C…) and risk (SEC-R…), is
[`docs/SECURITY.md`](../SECURITY.md).

## Rules for demo authors

1. **Record with test accounts only.** A recorded HAR contains whatever the API returned. Sign in as
   a demo user with fake data before running `tapframe record`.
2. **Seed fake data.** `seed/storage.json` and sample files ship inside the file as they are.
3. **Read the build warnings.** `tapframe build` strips `Authorization`, `Cookie`, `Set-Cookie` and
   similar headers from the HAR and flags values that look like tokens or keys. A warning names the
   file and the field, never the value. Fix the source data rather than ignoring the warning.
4. **Prefer `replay-only`.** Use `replay-then-live` or `live` only for public, read-only APIs, list
   exact hosts in `liveHosts`, and never ask visitors to log in to a real account inside a demo.
5. **Exclude dangerous routes.** Use `exclude` for screens like account deletion or payment settings
   (see [Demo data › Excluded routes](guides/demo-data.md#excluded-routes)).
6. **Host the runtime on its own origin** and never on your main site's origin (see
   [Deploying to production](guides/deployment.md#why-the-runtime-needs-its-own-domain)).

```jsonc
// tapframe.config.json: a safe default
{
  "seed": {
    "network": "seed/network.har",
    "networkPolicy": "replay-only",
  },
  "exclude": ["/settings/delete-account", "/billing"],
}
```

## What protects what

### Trust boundaries

```
 Visitor's browser
 ┌───────────────────────────────────────────────────────────────┐
 │  https://yoursite.com  (your page)                            │
 │   <tap-frame>  ── postMessage (origin-checked) ──┐            │
 │                                                  ▼            │
 │   ┌───────────────────────────────────────────────────────┐   │
 │   │ iframe  https://run.yoursite.com  (runtime origin)    │   │
 │   │  sandbox="allow-scripts allow-same-origin              │   │
 │   │           allow-popups allow-forms"                    │   │
 │   │  service worker: serves the app, replays the HAR,      │   │
 │   │                  blocks unlisted network access        │   │
 │   │  your demo app + client.js (storage kept in memory)    │   │
 │   └───────────────────────────────────────────────────────┘   │
 └───────────────────────────────────────────────────────────────┘
```

| Boundary                  | How it's enforced                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Your page ↔ the demo      | Different origins; sandboxed iframe; the player refuses a runtime on the page's own origin (`same-origin-runtime`)                            |
| The demo ↔ the network    | Service worker + CSP: only origins in your HAR (replay) or hosts in `liveHosts` (live) are reachable; cookies are never sent on live requests |
| Player ↔ runtime messages | Every message is checked for origin, source frame and shape; unknown messages are dropped                                                     |
| The CLI ↔ your project    | Builds run in `<project>/.tapframe/build-<id>/`; only that folder and the output file are written                                             |

### Controls you benefit from

| Area             | Control                                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| File integrity   | Every file in a `.tapframe` has a SHA-256 in `hashes.json`; the runtime refuses a tampered file (`integrity`)          |
| Zip safety       | No `..` or absolute paths, no links, entry count and size limits checked before and while unzipping                    |
| Demo pages' CSP  | No `eval`, no frames, network limited to your recorded origins or live hosts                                           |
| Storage          | `localStorage`, `sessionStorage` and cookies are in memory per session; IndexedDB is namespaced and deleted at the end |
| Secrets          | Sensitive headers and cookies removed from HAR files; token-like values flagged at build and record time               |
| Local servers    | `preview`, `serve-runtime` and `record` listen on loopback only (127.0.0.1 / ::1) and serve only their own files       |
| New-tab fallback | The demo tab never gets a reference to your page (`window.opener` is cut before any demo code runs)                    |

## Residual risks

These are known, accepted for now, and tracked in [`docs/SECURITY.md`](../SECURITY.md):

| ID      | Severity | Risk                                                                                                                                                                                              | What to do                                                                      |
| ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| SEC-R1  | High     | **All demos on one runtime origin share it.** Demos are kept apart from each other for honest apps, but a demo written to attack another open demo on the same runtime origin could read its data | Only embed demos you built. Use separate runtime origins for unrelated projects |
| SEC-R2  | High     | **Live mode carries real data.** Live requests reach real APIs                                                                                                                                    | Use `replay-only` unless you need live data; public read-only APIs only         |
| SEC-R3  | High     | **Secrets in the file.** Detection is pattern-based; unknown token formats and personal data aren't flagged                                                                                       | Record with test accounts; review your HAR and seeds                            |
| SEC-R4  | Medium   | **Integrity isn't authenticity.** Hashes detect damage, not a file someone rebuilt                                                                                                                | Serve demo files from your own origin over HTTPS                                |
| SEC-R8  | Low      | The demo CSP allows inline scripts (frameworks need them), so it doesn't stop XSS inside your own app                                                                                             | Treat demo input like any web app's                                             |
| SEC-R9  | Low      | Real Safari / iOS haven't been tested                                                                                                                                                             | Test your demo on a real iPhone before launch                                   |
| SEC-R10 | Medium   | Playwright's WebKit on Windows sends cookies on live requests despite `credentials: 'omit'` (a test-browser quirk)                                                                                | Another reason to prefer `replay-only`                                          |
| SEC-R12 | Low      | In monorepos, asset URLs inside the build can contain folder names from outside the app (never file contents)                                                                                     | Don't use secret or personal folder names                                       |

## Reporting a vulnerability

Please report security problems privately to the maintainers rather than in a public issue, with
steps to reproduce and the Tapframe version.
