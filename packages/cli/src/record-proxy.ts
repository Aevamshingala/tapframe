// `tapframe record` (M3.2): the recording proxy. A reverse proxy on 127.0.0.1 in front of the
// framework's dev server (also on 127.0.0.1), plain HTTP and WebSocket, that adds the recorder
// script to HTML pages and takes the recorder's reports on the same origin. It never forwards to any
// other address and never sees the app's API traffic: that goes from the browser to the real host.
//
// Only this proxy's own origin can report: the Host header must name it (no DNS rebinding), a report
// must be a same-origin JSON POST (other sites can't send one without a CORS preflight, which is
// never granted) to a path with this session's random token, and the CLI checks every field again.
import { timingSafeEqual } from 'node:crypto';
import {
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { connect, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';
import { injectScriptsHtml } from '@tapframe/core';
import { MAX_PAYLOAD_BYTES } from './har-record.js';
import { listen, type RunningServer } from './serve.js';

/** Paths the proxy answers itself; everything else goes to the dev server. */
export const RECORD_PREFIX = '/__tapframe_record/';
/** HTML larger than this is passed through without the recorder. */
const MAX_HTML_BYTES = 20 * 1024 * 1024;

export type RecordProxyOptions = {
  /** Proxy port on 127.0.0.1 (0 picks a free one). */
  port: number;
  /** The dev server's port on 127.0.0.1. */
  upstreamPort: number;
  /** Random per session; in the script and report paths. */
  token: string;
  /** The recorder script (recorderScript()). */
  script: string;
  /** One parsed report from the page (still untrusted: check it). */
  onReport(report: unknown): void;
  maxPayloadBytes?: number;
  /** For the port error. */
  label?: { role?: string; fix?: string };
};

export const scriptPath = (token: string) => `${RECORD_PREFIX}${token}/recorder.js`;
export const reportPath = (token: string) => `${RECORD_PREFIX}${token}/report`;

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function plain(res: ServerResponse, status: number, text: string, extra = {}) {
  res
    .writeHead(status, {
      'content-type': 'text/plain; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      ...extra,
    })
    .end(text);
}

/** Shown while the dev server is still starting (or after it stopped). Reloads itself. */
const WAITING_PAGE =
  '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="2"><title>tapframe record</title><p style="font:16px system-ui;margin:2em">Waiting for the dev server… this page reloads by itself.</p>';

export async function startRecordProxy(opts: RecordProxyOptions): Promise<RunningServer> {
  const maxPayload = opts.maxPayloadBytes ?? MAX_PAYLOAD_BYTES;
  const upstreamHost = `127.0.0.1:${opts.upstreamPort}`;
  const upstreamOrigin = `http://${upstreamHost}`;
  const tag = `<script src="${scriptPath(opts.token)}"></script>`;
  const sockets = new Set<Duplex>();
  let port = 0;
  const ownHosts = () => new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  /** The request's Host if it names this proxy, else null. */
  const ownHost = (req: IncomingMessage): string | null => {
    const host = (req.headers.host ?? '').toLowerCase();
    return ownHosts().has(host) ? host : null;
  };

  /** Request headers for the dev server: its own Host and Origin, no compression (to inject). */
  const upstreamHeaders = (headers: IncomingHttpHeaders, host: string): IncomingHttpHeaders => {
    const out: IncomingHttpHeaders = { ...headers, host: upstreamHost };
    const own = `http://${host}`;
    if (out.origin === own) out.origin = upstreamOrigin;
    if (typeof out.referer === 'string' && out.referer.startsWith(`${own}/`)) {
      out.referer = upstreamOrigin + out.referer.slice(own.length);
    }
    out['accept-encoding'] = 'identity';
    return out;
  };

  const ownRequest = (req: IncomingMessage, res: ServerResponse, host: string, path: string) => {
    const rest = path.slice(RECORD_PREFIX.length);
    const slash = rest.indexOf('/');
    const token = slash < 0 ? '' : rest.slice(0, slash);
    const name = slash < 0 ? '' : rest.slice(slash + 1);
    if (!sameToken(token, opts.token)) return plain(res, 404, 'Not found');
    if (name === 'recorder.js') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return plain(res, 405, 'Method not allowed', { allow: 'GET, HEAD' });
      }
      const body = Buffer.from(opts.script);
      res.writeHead(200, {
        'content-type': 'text/javascript; charset=utf-8',
        'content-length': body.byteLength,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    if (name !== 'report') return plain(res, 404, 'Not found');
    if (req.method !== 'POST') return plain(res, 405, 'Method not allowed', { allow: 'POST' });
    const site = req.headers['sec-fetch-site'];
    if (req.headers.origin !== `http://${host}` || (site !== undefined && site !== 'same-origin')) {
      return plain(res, 403, 'Reports are only accepted from the recording page.');
    }
    if (!/^application\/json(\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
      return plain(res, 415, 'Expected application/json.');
    }
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > maxPayload) {
      req.resume();
      return plain(res, 413, 'Report too large.', { connection: 'close' });
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size > maxPayload) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return plain(res, 413, 'Report too large.');
      let report: unknown;
      try {
        report = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return plain(res, 400, 'Invalid JSON.');
      }
      opts.onReport(report);
      res.writeHead(204, { 'cache-control': 'no-store' }).end();
    });
  };

  const proxyRequest = (req: IncomingMessage, res: ServerResponse, host: string) => {
    const up = httpRequest(
      {
        host: '127.0.0.1',
        port: opts.upstreamPort,
        method: req.method,
        path: req.url,
        headers: upstreamHeaders(req.headers, host),
      },
      (upRes) => {
        const headers: IncomingHttpHeaders = { ...upRes.headers };
        const location = headers.location;
        if (typeof location === 'string' && location.startsWith(upstreamOrigin)) {
          headers.location = `http://${host}${location.slice(upstreamOrigin.length)}`;
        }
        const status = upRes.statusCode ?? 502;
        const html =
          req.method === 'GET' &&
          status === 200 &&
          /^text\/html/i.test(String(headers['content-type'] ?? '')) &&
          !headers['content-encoding'];
        if (!html) {
          res.writeHead(status, upRes.statusMessage, headers);
          upRes.pipe(res);
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        upRes.on('data', (chunk: Buffer) => {
          size += chunk.byteLength;
          chunks.push(chunk);
        });
        upRes.on('end', () => {
          const body = Buffer.concat(chunks);
          const out =
            size > MAX_HTML_BYTES
              ? body
              : Buffer.from(injectScriptsHtml(body.toString('utf8'), tag));
          // The page carries this session's token: never cache it, never revalidate an old copy.
          delete headers['content-length'];
          delete headers.etag;
          delete headers['last-modified'];
          delete headers['transfer-encoding'];
          res.writeHead(status, upRes.statusMessage, {
            ...headers,
            'cache-control': 'no-store',
            'content-length': out.byteLength,
          });
          res.end(out);
        });
        upRes.on('error', () => res.destroy());
      },
    );
    up.on('error', () => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const accept = String(req.headers.accept ?? '');
      if (req.method === 'GET' && accept.includes('text/html')) {
        res
          .writeHead(503, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
          })
          .end(WAITING_PAGE);
      } else plain(res, 502, "tapframe record: the dev server isn't answering.");
    });
    // Streams (server-sent events) end when the browser goes away.
    res.on('close', () => {
      if (!res.writableFinished) up.destroy();
    });
    req.pipe(up);
  };

  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    const host = ownHost(req);
    if (!host) return plain(res, 421, 'tapframe record: unexpected Host header.');
    const path = (req.url ?? '/').split('?')[0]!;
    if (path.startsWith(RECORD_PREFIX)) return ownRequest(req, res, host, path);
    proxyRequest(req, res, host);
  };

  /** WebSocket (HMR, hot restart) and other upgrades go to the dev server byte for byte. */
  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    const host = ownHost(req);
    if (!host || (req.url ?? '').startsWith(RECORD_PREFIX)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n');
      return;
    }
    const upstream: Socket = connect(opts.upstreamPort, '127.0.0.1', () => {
      const headers = upstreamHeaders(req.headers, host);
      delete headers['accept-encoding'];
      let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
      for (const [name, value] of Object.entries(headers)) {
        for (const v of Array.isArray(value) ? value : [value]) {
          if (v !== undefined) raw += `${name}: ${v}\r\n`;
        }
      }
      upstream.write(`${raw}\r\n`);
      if (head.byteLength) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    sockets.add(upstream);
    upstream.on('close', () => {
      sockets.delete(upstream);
      socket.destroy();
    });
    upstream.on('error', () => socket.destroy());
    socket.on('close', () => upstream.destroy());
  };

  const servers: Server[] = [];
  const server = await listen(handler, opts.port, opts.label, {
    ipv6: false,
    setup: (s) => {
      servers.push(s);
      s.on('upgrade', upgrade);
    },
  });
  port = server.port;
  return {
    ...server,
    close: async () => {
      for (const s of sockets) s.destroy();
      for (const s of servers) s.closeAllConnections();
      await server.close();
    },
  };
}
