---
title: Deploying to production
description: Host the runtime on its own domain, serve the player and your demo files, and point your site at them. Why the runtime needs a separate domain, step-by-step setups for Cloudflare Pages, Netlify, Vercel and nginx, and a go-live checklist.
order: 16
---

# Deploying to production

## Summary

A live Tapframe demo is made of three things, and each one has a home:

| Piece                     | What it is                                                          | Where it goes                                               |
| ------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| **Your `.tapframe` file** | The built app (one file per demo)                                   | Your website's static files, next to the page that shows it |
| **The player**            | `player.js` (or `@tapframe/player` / `@tapframe/react` from npm)    | Your website, bundled or loaded from a CDN                  |
| **The runtime**           | `runtime.html`, `runtime.js`, `sw.js`, `__tapframe/` (static files) | **Its own domain**, for example `https://run.yoursite.com`  |

Then one attribute ties them together:

```html
<tap-frame src="/demos/my-app.tapframe" runtime-origin="https://run.yoursite.com"></tap-frame>
```

The rest of this page explains why the runtime needs its own domain and how to deploy it.

> `runtime-origin` is **required**. Its built-in default, `https://run.tapframe.dev`, is not live,
> so a player without it can't start.

## Why the runtime needs its own domain

The runtime is where the demo app actually runs. Two of the things it does make it unsafe, or
simply broken, to put on the same domain as your website.

**1. Its service worker takes over the whole domain.** The runtime installs a service worker with
scope `/`. A service worker sits in front of every request made on its domain. That is how the
demo's files are served from memory and how recorded API responses are replayed. On your main
domain it would sit in front of your own pages too.

**2. The demo's code is kept away from your site.** The player loads the runtime in an iframe with
`allow-same-origin`, which the service worker and Cache Storage need. That flag is safe only
because the iframe's origin is not your site's origin: the browser then keeps the demo from reading
your site's cookies, sessions, `localStorage` or DOM.

The player enforces this rule. If `runtime-origin` equals the page's own origin (or isn't `http:` /
`https:`), it refuses to start, logs a console error and dispatches `error` with code
`same-origin-runtime`.

### A subdomain is enough

The browser treats every **origin** (scheme + host + port) separately, so you don't need to buy a
new domain:

```
https://yoursite.com          ← your website + <tap-frame>
https://run.yoursite.com      ← the runtime only
```

**When a separate registrable domain is better:** if your site sets cookies for the whole domain
(`Domain=.yoursite.com`, common for logins shared across subdomains), the browser also attaches
them to requests to `run.yoursite.com`. The runtime never reads or forwards them, but for complete
separation use something like `yoursite-demos.com` for the runtime.

### Requirements for the runtime host

- **HTTPS.** Service workers only run on secure origins (`localhost` is the one exception).
- **Served at the root** of its origin (`https://run.yoursite.com/runtime.html`, not
  `https://yoursite.com/runtime/runtime.html`), because the worker's scope is `/`.
- **Static only.** No server code, no database, no build step on the host.
- **The right headers** (below).
- **Nothing else on that origin.** The worker claims every page on it.

## Step 1: Get the runtime files

From a clone of the Tapframe repository:

```sh
pnpm install
pnpm build
```

The runtime is now in `packages/runtime/dist/`:

```
packages/runtime/dist/
├── runtime.html
├── runtime.js
├── sw.js
└── __tapframe/
    ├── client.js
    ├── fonts/          (Roboto and Inter, with their OFL licences)
    └── samples/
        └── photo.jpg   (the default camera photo)
```

Deploy the **contents** of this folder, so `runtime.html` is at the root of the domain. (If the
folder also contains `index.js` or `index.d.ts` from a library build, they're harmless.)

> The same files ship inside the CLI at `node_modules/tapframe/assets/runtime/` once `tapframe` is
> installed from npm, so you can also deploy from there without cloning the repository.

## Step 2: Set the headers

| File           | Header                                       | Why                                                                                      |
| -------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| every file     | `X-Content-Type-Options: nosniff`            | Browsers never guess a file's type                                                       |
| every file     | `Cache-Control: no-cache`                    | Runtime URLs carry no version, so a long cache would keep an old runtime after an update |
| `runtime.html` | `Content-Security-Policy: frame-ancestors *` | Any page may frame the runtime (that's how the player embeds it)                         |
| `runtime.html` | **no** `X-Frame-Options`                     | It would block the iframe. Many hosts add it by default: turn it off                     |

`runtime.html` also carries its own strict CSP in a `<meta>` tag, and the service worker sets the
CSP of the demo's pages itself. You don't configure those.

These are exactly the headers `tapframe serve-runtime` sends locally, so a demo that plays with
`serve-runtime` behaves the same on your host.

## Step 3: Deploy

Pick the host you already use. Each recipe ends with the runtime at `https://run.yoursite.com`.

### Cloudflare Pages

1. Create `packages/runtime/dist/_headers`:

   ```
   /*
     X-Content-Type-Options: nosniff
     Cache-Control: no-cache

   /runtime.html
     Content-Security-Policy: frame-ancestors *
   ```

   `pnpm build` may empty `dist/`, so add this file again after each build (or copy it in a
   script, see [Automating the deploy](#automating-the-deploy)).

2. Deploy:

   ```sh
   npx wrangler login
   npx wrangler pages deploy packages/runtime/dist --project-name tapframe-runtime
   ```

   You get a working URL straight away, such as `https://tapframe-runtime.pages.dev`. It is already
   a separate origin, so you can test with it before adding your own domain.

3. Add your domain: dashboard › **Workers & Pages** › `tapframe-runtime` › **Custom domains** ›
   **Set up a domain** › `run.yoursite.com`. If your DNS is on Cloudflare the record is created for
   you; otherwise add the CNAME shown below.

### Netlify

1. Create the same `_headers` file as for Cloudflare Pages in `packages/runtime/dist/`.
2. Deploy:

   ```sh
   npx netlify login
   npx netlify deploy --dir packages/runtime/dist --prod
   ```

3. Site settings › **Domain management** › **Add a domain** › `run.yoursite.com`.

### Vercel

1. Create `packages/runtime/dist/vercel.json`:

   ```json
   {
     "headers": [
       {
         "source": "/(.*)",
         "headers": [
           { "key": "X-Content-Type-Options", "value": "nosniff" },
           { "key": "Cache-Control", "value": "no-cache" }
         ]
       },
       {
         "source": "/runtime.html",
         "headers": [{ "key": "Content-Security-Policy", "value": "frame-ancestors *" }]
       }
     ]
   }
   ```

2. Deploy from that folder:

   ```sh
   cd packages/runtime/dist
   npx vercel --prod
   ```

3. Project › **Settings** › **Domains** › `run.yoursite.com`.

### nginx (your own server)

```nginx
server {
  listen 443 ssl http2;
  server_name run.yoursite.com;
  # ssl_certificate / ssl_certificate_key: from Let's Encrypt (certbot) or your provider

  root /var/www/tapframe-runtime;   # the contents of packages/runtime/dist

  add_header X-Content-Type-Options nosniff always;
  add_header Cache-Control no-cache always;

  location = /runtime.html {
    add_header X-Content-Type-Options nosniff always;
    add_header Cache-Control no-cache always;
    add_header Content-Security-Policy "frame-ancestors *" always;
  }

  location / {
    try_files $uri =404;
  }
}
```

nginx doesn't inherit `add_header` into a `location` that sets its own, which is why the first two
headers are repeated. Don't add `X-Frame-Options` anywhere on this server.

### Amazon S3 + CloudFront

Upload the folder to a bucket, put CloudFront in front of it with your certificate, and attach a
**response headers policy** with the headers from Step 2 (a second policy, or a CloudFront Function,
for the `runtime.html` CSP). Make sure the managed "security headers" policy, which adds
`X-Frame-Options`, is **not** attached.

### DNS for the subdomain

If your domain's DNS isn't managed by the host, add one record wherever it is managed (Cloudflare,
GoDaddy, Namecheap, Route 53…):

```
Type: CNAME    Name: run    Value: <the host's address, e.g. tapframe-runtime.pages.dev>
```

Wait a few minutes for the certificate to be issued, then open
`https://run.yoursite.com/runtime.html`. A blank page with no error means the runtime is up.

## Step 4: Serve the player

Choose one way:

**From npm with a bundler** (Vite, webpack, Next.js…):

```sh
npm install @tapframe/player@beta
```

```js
import '@tapframe/player'; // defines <tap-frame> once
```

**From a CDN** (no build step), pinned to an exact version:

```html
<script src="https://cdn.jsdelivr.net/npm/@tapframe/player@0.1.0-beta.0/dist/player.js"></script>
```

**Self-hosted:** copy `packages/player/dist/player.js` (or
`node_modules/@tapframe/player/dist/player.js`) into your site's static files.

**React and Next.js:** use [`@tapframe/react`](react.md).

## Step 5: Publish your demo file

1. Build it in your app's folder: `npx tapframe build` (see the [CLI reference](cli.md)).
2. Copy `dist/<id>-<version>-<build>.tapframe` into your site, for example
   `public/demos/my-app.tapframe`. Renaming it is fine.
3. Deploy your site as usual.

The player downloads the file with `fetch()`. Keep it on **your site's** origin. If it lives on
another domain (a bucket, a CDN), that server must send CORS headers such as
`Access-Control-Allow-Origin: https://yoursite.com`.

The file is public once it's on your site: anyone can download and unzip it. Build demos with
**test accounts and demo data only** (see [Demo data](demo-data.md) and [Security](../security.md)).

Optional, for faster repeat loads: serve `.tapframe` files with a long cache and a new file name per
build (the default name already contains a build id), for example
`Cache-Control: public, max-age=31536000, immutable`.

## Step 6: Put it on the page

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Try our app</title>
  </head>
  <body>
    <tap-frame
      src="/demos/my-app.tapframe"
      runtime-origin="https://run.yoursite.com"
      device="iphone-16"
      autoplay="click"
      controls="restart,back,rotate,fullscreen"
    ></tap-frame>
    <script src="/player.js"></script>
  </body>
</html>
```

Every attribute is described in [Embedding the player](embedding-the-player.md).

## Go-live checklist

- [ ] `https://run.yoursite.com/runtime.html` loads over HTTPS.
- [ ] Its response has `Content-Security-Policy: frame-ancestors *` and **no** `X-Frame-Options`
      (DevTools › Network › `runtime.html` › Headers).
- [ ] `runtime-origin` on your page is exactly `https://run.yoursite.com` (no path, no trailing
      slash needed).
- [ ] The demo plays on your page. DevTools › Application › Service workers shows `sw.js` active
      for `run.yoursite.com`.
- [ ] Nothing in the console about `same-origin-runtime`, CSP or CORS.
- [ ] The demo works in Chrome, Firefox and Safari, including on a real phone (phones get the
      full-screen "Open demo" overlay). Real Safari and iOS haven't been tested by the project yet.
- [ ] The `.tapframe` file contains only demo data.

## Updating

- **A new demo build:** build, copy the new file, redeploy your site. If you keep the same file name
  and cache it, purge the cache.
- **A new Tapframe version:** update `tapframe`, `@tapframe/player` (or `@tapframe/react`) and
  redeploy the runtime from the same version. Keep the player and runtime on the **same version**:
  they share the bridge protocol. Rebuild demos if the release notes say the file format changed.

## Automating the deploy

A script in your repository keeps the headers file from being forgotten. For example, with
Cloudflare Pages:

```jsonc
// package.json
{
  "scripts": {
    "deploy:runtime": "cp deploy/_headers node_modules/tapframe/assets/runtime/_headers && wrangler pages deploy node_modules/tapframe/assets/runtime --project-name tapframe-runtime",
  },
}
```

And a GitHub Actions job that runs it on every push to `main`:

```yaml
name: deploy-runtime
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm run deploy:runtime
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

## Troubleshooting a deployment

| Symptom                                          | Cause                                                               | Fix                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------- |
| "This demo can't start." + `same-origin-runtime` | `runtime-origin` is your site's own origin, or not http(s)          | Use the runtime's own subdomain                                      |
| The frame stays blank, console mentions framing  | `X-Frame-Options` or a `frame-ancestors` CSP on `runtime.html`      | Remove `X-Frame-Options`; set `frame-ancestors *`                    |
| "Demo didn't start." (`runtime-timeout`)         | Wrong `runtime-origin` URL, DNS not ready, or the host is down      | Open `<runtime-origin>/runtime.html` directly; check the URL and DNS |
| "This browser can't run the demo here."          | Service workers blocked (private mode, browser policy) or not HTTPS | Serve over HTTPS; the visitor can use **Open demo in a new tab**     |
| "Couldn't load this demo." (`fetch-failed`)      | Wrong `src`, 404, or a cross-origin file without CORS               | Check the file URL in the Network tab; add CORS headers              |
| An old runtime keeps running after an update     | Long cache on runtime files                                         | Use `Cache-Control: no-cache` on every runtime file                  |

More in [Troubleshooting](troubleshooting.md) and [Error codes](../reference/error-codes.md).
