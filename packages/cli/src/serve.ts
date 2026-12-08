// The local servers behind `tapframe preview` and `tapframe serve-runtime` (spec › Runtime origin ›
// Hosting, Phase 1). Plain node:http, GET/HEAD only, files from one folder, loopback only.
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, relative, resolve, sep } from 'node:path';
import { CliError, EXIT } from './errors.js';

export const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.tapframe': 'application/zip',
};

/**
 * Runtime origin headers (spec › Hosting): `runtime.html` may be framed by any page
 * (`frame-ancestors *`, never `X-Frame-Options`). Every file is `no-cache` (revalidated with its
 * ETag): Phase 1 runtime URLs carry no version, so a long cache would keep an old runtime after a
 * CLI update (M1.11-a).
 */
export function runtimeHeaders(path: string): Record<string, string> {
  return path === '/runtime.html' ? { 'content-security-policy': 'frame-ancestors *' } : {};
}

/** Extra routes: URL path → a file anywhere (e.g. the demo file next to the playground page). */
export type StaticOptions = {
  root: string;
  headers?: (path: string) => Record<string, string>;
  routes?: Readonly<Record<string, string>>;
  /** Replaces a served text file's body (the playground's runtime-origin). */
  transform?: (path: string, body: Buffer) => Buffer;
};

/** The file under `root` for a URL path, or null when the path leaves the folder. */
export function resolveUnder(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const base = resolve(root);
  const file = resolve(base, `.${decoded.endsWith('/') ? `${decoded}index.html` : decoded}`);
  const rel = relative(base, file);
  return rel === '' || rel.startsWith('..') || rel.split(sep).includes('..') ? null : file;
}

export function staticHandler(opts: StaticOptions) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const base = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...base, allow: 'GET, HEAD' }).end();
      return;
    }
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const file = opts.routes?.[path] ?? resolveUnder(opts.root, path);
    const info = file ? await stat(file).catch(() => undefined) : undefined;
    if (!file || !info?.isFile()) {
      res.writeHead(404, { ...base, 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    let body: Buffer = await readFile(file);
    if (opts.transform) body = opts.transform(path, body);
    const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    const headers = {
      ...base,
      'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      etag,
      ...opts.headers?.(path),
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers).end();
      return;
    }
    res.writeHead(200, { ...headers, 'content-length': body.byteLength });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

export type RunningServer = { url: string; port: number; close(): Promise<void> };

/**
 * Listens on `port` on the loopback addresses only (127.0.0.1, and ::1 where available), so the
 * demo isn't reachable from the network. A taken port is a usage error with a fix (exit 2).
 */
export async function listen(
  handler: ReturnType<typeof staticHandler>,
  port: number,
  /** For the error: what the port is for, and how to fix a clash. */
  label: { role?: string; fix?: string } = {},
  /**
   * `ipv6: false` binds 127.0.0.1 only (tapframe record). `setup` runs on each server before it
   * listens (e.g. to handle WebSocket upgrades).
   */
  opts: { ipv6?: boolean; setup?: (server: Server) => void } = {},
): Promise<RunningServer> {
  const servers: Server[] = [];
  const bind = (host: string, at: number) =>
    new Promise<void>((done, fail) => {
      const server = createServer((req, res) => {
        handler(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
      });
      opts.setup?.(server);
      server.once('error', fail);
      server.listen(at, host, () => {
        servers.push(server);
        done();
      });
    });
  const close = () =>
    Promise.all(servers.map((s) => new Promise<void>((done) => s.close(() => done())))).then(
      () => undefined,
    );
  try {
    await bind('127.0.0.1', port);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    throw new CliError(
      EXIT.invalid,
      code === 'EADDRINUSE'
        ? `Port ${port}${label.role ? ` (${label.role})` : ''} is already in use.`
        : `Couldn't listen on port ${port}${label.role ? ` (${label.role})` : ''} (${code ?? (error as Error).message}).`,
      label.fix ?? 'Stop whatever uses it, or pass --port <port>.',
    );
  }
  // Port 0 (tests) picks a free port; the IPv6 listener then uses the same one.
  const actual = (servers[0]!.address() as AddressInfo).port;
  if (opts.ipv6 === false) return { url: `http://127.0.0.1:${actual}`, port: actual, close };
  // IPv6 loopback, so http://localhost works where it resolves to ::1 first. Optional.
  await bind('::1', actual).catch(() => undefined);
  return { url: `http://localhost:${actual}`, port: actual, close };
}

export function parsePort(value: string, flag = '--port'): number {
  const port = Number(value);
  if (!/^\d+$/.test(value.trim()) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new CliError(
      EXIT.invalid,
      `${flag}: '${value}' isn't a port.`,
      `Use a number from 1 to 65535, e.g. ${flag} 4280.`,
    );
  }
  return port;
}
