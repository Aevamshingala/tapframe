---
title: Demo data
description: Make every session start from the same state. Storage seeds, sample files, recorded network responses (HAR), network policies, live hosts, excluded routes, posters, and how secrets are removed.
order: 23
---

# Demo data

A demo should open on a useful screen with realistic data, without touching real accounts or APIs.
Tapframe packs **seeds** into the `.tapframe` file, and every session (every load, every restart,
every reload) starts again from them.

| Seed             | Config field   | In the file         | Used by                                              |
| ---------------- | -------------- | ------------------- | ---------------------------------------------------- |
| Storage snapshot | `seed.storage` | `seed/storage.json` | `localStorage`, `storage` and `secure-storage` shims |
| Sample files     | `seed.files`   | `seed/files/**`     | `camera` (`options.photo`), `filesystem`             |
| Recorded network | `seed.network` | `seed/network.har`  | the service worker (replay)                          |
| Poster           | `poster`       | `poster.<ext>`      | packed for the player (see below)                    |

All paths are project-relative and must stay inside the project.

> **A `.tapframe` file is public once embedded.** Anyone can download and unzip it. Record with
> **test accounts and fake data only**, never with real customer data or production credentials.

## Storage snapshot

`demo/storage.json`, with `"seed": { "storage": "demo/storage.json" }` in the config:

```json
{
  "localStorage": { "onboarded": "true" },
  "storage": { "count": "3", "favourites": "[\"tea\",\"coffee\"]" },
  "secureStorage": { "session": "demo-session" }
}
```

| Map             | What it seeds                                                             |
| --------------- | ------------------------------------------------------------------------- |
| `localStorage`  | The app frame's in-memory `window.localStorage` (client.js)               |
| `storage`       | `@react-native-async-storage/async-storage`; Flutter `shared_preferences` |
| `secureStorage` | `expo-secure-store`; `flutter_secure_storage`                             |

Values are strings. For Flutter's `shared_preferences`, a value that parses as a JSON number, boolean
or list of strings becomes that type (`"3"` → int 3, `"true"` → bool, `"[\"a\"]"` → `List<String>`);
anything else stays text. The legacy `SharedPreferences` API sees seeds under its default `flutter.`
prefix.

How it reaches the app: the worker parses the file when the session is stored and puts it in
`window.__tapframe_boot.storage`; client.js and the shims read it from there. Changes the app makes
live in memory only and vanish on restart.

## Sample files

```json
"seed": { "files": "demo/files" }
```

Everything in the folder is packed as `seed/files/<relative path>` and served to the app at
`/__seed/files/<relative path>`.

- **Camera:** set `"shims": { "expo-image-picker": { "options": { "photo": "photos/beach.jpg" } } }`
  (path inside the seed folder). Without it the runtime's default sample photo is used
  (`/__tapframe/samples/photo.jpg`, an original abstract 1080×1440 JPEG).
- **Filesystem:** seed files appear in the in-memory file tree. They're fetched on first read; the
  boot data has no file list, so `readDirectoryAsync` lists a seed file only after it has been read.

## Recorded network (HAR)

Most apps call APIs on startup. In a demo, those calls are answered from a **recorded HAR** by the
runtime's service worker, so no request leaves the visitor's browser and the demo shows the same
data every time.

```json
"seed": {
  "network": "demo/network.har",
  "networkPolicy": "replay-only",
  "ignoreParams": ["_", "t", "timestamp", "cacheBust"]
}
```

### Recording a HAR

**With `tapframe record` (recommended).** Sign in to your app with a **test account**, then:

```sh
npx tapframe record --hosts api.example.com
```

The browser opens your app through a local recording proxy. Go through every screen the demo should
show, then press **Ctrl+C** (or `q` + **Enter**). The responses from the listed hosts are cleaned of
secrets and saved to `seed.network` (default `seed/network.har`). To add screens later, run it
again with `--append`; to start over, use `--force`. All options are in the
[CLI reference](cli.md#tapframe-record).

**By hand with DevTools.** Useful when the dev server can't run under `record`:

1. Run your app's web dev server (`npx expo start --web`, or `flutter run -d chrome`).
2. Open DevTools › Network, tick "Preserve log", and use the app through the screens the demo
   shows, signed in with a **test account**.
3. Right-click the request list › **Save all as HAR** (Chrome: "Save all as HAR with content").
4. Put it in the project (e.g. `demo/network.har`) and point `seed.network` at it.

Either way, `tapframe build` cleans and scans the HAR again before packing it.

### How requests are matched

Only **cross-origin** requests (to an API host, not the app's own files) go through the HAR, except
images, fonts and stylesheets, which always go to the network.

**Key** = method + normalized URL (+ body hash):

1. Method upper-cased.
2. URL = origin + path, then the query with every parameter in `ignoreParams` removed and the rest
   **sorted by name, then value**. The fragment is dropped.
3. For `POST`, `PUT` and `PATCH`: plus the sha256 of the request body.

```
GET https://api.example.com/items?limit=10&page=2
POST https://api.example.com/search 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
```

- **Hit** → the recorded status, headers and body (base64 bodies decoded).
- **Repeated identical requests** replay in recording order, then the **last one repeats**.
  (Counters live in worker memory; a worker restart resets the order.)
- Entries that can't be replayed are skipped: malformed, invalid URL, or status outside 200–599
  (e.g. Chrome's status 0 for blocked requests).
- Replayed responses never set cookies: `set-cookie`, `set-cookie2`, `content-encoding`,
  `content-length`, `transfer-encoding`, `connection`, `keep-alive` and HTTP/2 pseudo-headers are
  dropped. 204 / 205 / 304 responses have no body.

### Network policies

| `networkPolicy`         | Recorded request                 | Not recorded, host in `liveHosts` | Not recorded, other host |
| ----------------------- | -------------------------------- | --------------------------------- | ------------------------ |
| `replay-only` (default) | replay                           | **503**                           | **503**                  |
| `replay-then-live`      | replay                           | real network                      | **503**                  |
| `live`                  | **ignored**: HAR not used at all | real network (always fresh)       | **503**                  |

A **503** has the body `{ "error": "tapframe: response not recorded" }`, and the app frame is told
(`network.miss` with origin + path only, forwarded to the player as an `analytics.event`).

`liveHosts` entries are a host (`api.example.com`), a host and port (`localhost:8080`) or an origin
(`https://api.example.com`). **Wildcards never match.**

Live requests are sent with `credentials: 'omit'`, `referrerPolicy: 'no-referrer'` and
`cache: 'no-store'`, so the visitor's own cookies for that API are never used by a demo and no
referrer leaks. (Known exception: Playwright's WebKit on Windows ignores `credentials: 'omit'`,
SEC-R10.)

> Live mode reaches real APIs. Only use it with test backends and test accounts; a visitor might
> type real data into a demo.

### The CSP follows the policy

Browsers check the Content-Security-Policy **before** a request reaches the service worker, so a
recorded origin must be allowed in `connect-src` or it can never be replayed. The worker builds
`connect-src` per session with least privilege:

| Policy             | `connect-src`                      |
| ------------------ | ---------------------------------- |
| `replay-only`      | `'self'` + every origin in the HAR |
| `live`             | `'self'` + `liveHosts`             |
| `replay-then-live` | `'self'` + both                    |

Any other origin is blocked by the browser with a CSP violation.

### Secrets are removed before packing (SEC-R3)

`core.pack` cleans the HAR **before anything is hashed or zipped**:

- Removed from every request and response: `Authorization`, `Proxy-Authorization`, `Cookie`,
  `Set-Cookie`, `Set-Cookie2`, and API-key / token headers (`X-Api-Key`, `Api-Key`,
  `x-goog-api-key`, `X-Auth-Token`, `X-Access-Token`, `X-Amz-Security-Token`, `X-Client-Secret`, …:
  any name ending in `api-key`, `apikey`, `auth-token`, `access-token`, `session-token`,
  `security-token`, `private-token` or `client-secret`).
- Every HAR `cookies` list is emptied.

Then the HAR **and** the storage seed are **scanned** for potential secrets:

| Detected                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JWTs; `Bearer` and `Basic` credentials; PEM private keys                                                                                                                                                            |
| AWS access keys (`AKIA…`, `ASIA…`), Google API keys (`AIza…`), GitHub tokens (`ghp_…`, `github_pat_…`), Slack tokens (`xox…-`), Stripe secret keys (`sk_live_…`, `rk_live_…`)                                       |
| Credentials in URLs (`scheme://user:pass@host`)                                                                                                                                                                     |
| Secret-like query parameters, form fields, JSON keys and header names (`password`, `secret`, `token`, `api_key`, `access_key`, `private_key`, `session_id`, `auth`, `sig`, `credential`…) with a real-looking value |

The build prints **one warning per finding** with the file, entry, field, method and origin + path
(token-like path segments shown as `…`). **Values are never printed.** Findings don't fail the build:
review them and re-record. Up to 100 findings are listed, the rest counted.

A HAR that isn't valid JSON can't be cleaned, so the build **stops** (`invalid-seed`, exit 2).

Residual risk: detection is pattern-based. A secret in an unknown format, or personal data (names,
emails, addresses) in a response body, isn't flagged. The storage seed is packed as is (the app
reads it on purpose).

## Excluded routes

Block screens that make no sense in a demo (delete account, payment settings…):

```json
"exclude": ["/settings/delete-account", "/billing"]
```

A path matches when it **equals** an entry or **starts with entry + `/`** (`/billing` blocks
`/billing` and `/billing/cards`, not `/billing-faq`). Query and hash are ignored; no wildcards. On a
match, client.js calls `history.back()` and the player shows the toast **"Not available in this
demo"** (once per path within 1 s; Flutter's navigator hits the same path twice per navigation).

## Start path

`"startPath": "/details"` opens the app on that route. The player's `start-path` attribute overrides
it per embed. It must start with one `/`; anything else falls back to `/`.

## Session length

`"session": { "maxMinutes": 5 }` (1–60, default 10). Then the player shows "Demo ended · Restart".
Every reload starts a fresh session anyway.

## Poster

`"poster": "demo/poster.webp"` (`.webp`, `.png`, `.jpg`, `.jpeg`) is packed as `poster.<ext>` and
named in `manifest.poster`, for a still image of roughly 412×915. In Phase 1 the player shows the
image from its own `poster` attribute (or a generic phone screen); host the image next to the page
and set `poster="…"` on the element.

## Checklist for a good demo

- [ ] `tapframe doctor` shows nothing blocking.
- [ ] Recorded with a test account; build warnings reviewed (no real secrets).
- [ ] Every API call the demo makes is in the HAR (watch the browser console for 503s and CSP
      violations, or listen for `analytics.event` `network.miss`).
- [ ] Storage seed puts the app past onboarding/login if that isn't the point of the demo.
- [ ] Destructive or irrelevant screens are in `exclude`.
- [ ] Shim options set: products for purchases, a user for sign-in, coordinates for location.
- [ ] File under 10 MB if possible.
