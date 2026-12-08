import { createServer, request, type IncomingHttpHeaders, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { reportPath, scriptPath, startRecordProxy } from './record-proxy.js';
import type { RunningServer } from './serve.js';

const TOKEN = 'test-token-1234567890';
const PAGE =
  '<!doctype html><html><head><meta charset="utf-8"><title>App</title></head><body>app</body></html>';

let upstream: Server;
let upstreamPort: number;
let seen: { url?: string; headers: IncomingHttpHeaders }[];
let proxy: RunningServer;
let reports: unknown[];

beforeEach(async () => {
  seen = [];
  reports = [];
  upstream = createServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers });
    if (req.url === '/' || req.url === '/details') {
      res.writeHead(200, {
        'content-type': 'text/html',
        etag: '"x"',
        'content-length': PAGE.length,
      });
      res.end(PAGE);
    } else if (req.url === '/app.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end('console.log(1)');
    } else if (req.url === '/redirect') {
      res.writeHead(302, { location: `http://127.0.0.1:${upstreamPort}/details` }).end();
    } else if (req.url === '/echo' && req.method === 'POST') {
      req.pipe(res);
    } else res.writeHead(404).end();
  });
  upstream.on('upgrade', (req, socket) => {
    seen.push({ url: req.url, headers: req.headers });
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: upgrade\r\n\r\n',
    );
    socket.on('data', (d: Buffer) => socket.write(`echo:${d.toString()}`));
    // http servers allow half-open sockets: end ours when the proxy ends its side.
    socket.on('end', () => socket.end());
    socket.on('error', () => socket.destroy());
  });
  await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', () => done()));
  upstreamPort = (upstream.address() as AddressInfo).port;
  proxy = await startRecordProxy({
    port: 0,
    upstreamPort,
    token: TOKEN,
    script: 'window.recorded = true;',
    onReport: (r) => reports.push(r),
  });
});

afterEach(async () => {
  await proxy.close();
  upstream.closeAllConnections();
  await new Promise<void>((done) => upstream.close(() => done()));
});

/** A raw request so the Host and Origin headers are exactly what the test says. */
function send(
  path: string,
  opts: { method?: string; headers?: Record<string, string>; body?: string; port?: number } = {},
): Promise<{ status: number; headers: IncomingHttpHeaders; body: string }> {
  return new Promise((done, fail) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: opts.port ?? proxy.port,
        path,
        method: opts.method ?? 'GET',
        headers: { host: `127.0.0.1:${proxy.port}`, ...opts.headers },
      },
      (res) => {
        let body = '';
        res.on('data', (c: Buffer) => (body += c.toString()));
        res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', fail);
    req.end(opts.body);
  });
}

const own = () => `http://127.0.0.1:${proxy.port}`;
const reportHeaders = (extra: Record<string, string> = {}) => ({
  origin: own(),
  'content-type': 'application/json',
  ...extra,
});

describe('recording proxy: loopback only, dev server behind it', () => {
  it('listens on 127.0.0.1 only', () => {
    expect(proxy.url).toBe(`http://127.0.0.1:${proxy.port}`);
  });

  it('adds the recorder script to HTML pages, uncached; passes other files unchanged', async () => {
    const page = await send('/details', { headers: { 'accept-encoding': 'gzip' } });
    expect(page.status).toBe(200);
    expect(page.body).toBe(
      PAGE.replace(
        '<meta charset="utf-8">',
        `<meta charset="utf-8"><script src="${scriptPath(TOKEN)}"></script>`,
      ),
    );
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers.etag).toBeUndefined();
    expect(Number(page.headers['content-length'])).toBe(Buffer.byteLength(page.body));
    // The dev server sees its own Host and no compression request.
    expect(seen.at(-1)!.headers.host).toBe(`127.0.0.1:${upstreamPort}`);
    expect(seen.at(-1)!.headers['accept-encoding']).toBe('identity');
    const js = await send('/app.js');
    expect(js.body).toBe('console.log(1)');
    const posted = await send('/echo', { method: 'POST', body: 'payload' });
    expect(posted.body).toBe('payload');
  });

  it('rewrites the Origin, Referer and redirects between the two origins', async () => {
    await send('/app.js', { headers: { origin: own(), referer: `${own()}/details` } });
    expect(seen.at(-1)!.headers.origin).toBe(`http://127.0.0.1:${upstreamPort}`);
    expect(seen.at(-1)!.headers.referer).toBe(`http://127.0.0.1:${upstreamPort}/details`);
    const r = await send('/redirect');
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe(`${own()}/details`);
  });

  it('refuses requests for another Host (DNS rebinding) without reaching the dev server', async () => {
    const before = seen.length;
    for (const host of ['evil.test', `evil.test:${proxy.port}`, `127.0.0.1:${upstreamPort}`]) {
      const r = await send('/', { headers: { host } });
      expect(r.status).toBe(421);
    }
    expect(seen.length).toBe(before);
    expect((await send('/', { headers: { host: `localhost:${proxy.port}` } })).status).toBe(200);
  });

  it('serves the script only under this session’s token', async () => {
    const ok = await send(scriptPath(TOKEN));
    expect(ok.status).toBe(200);
    expect(ok.body).toBe('window.recorded = true;');
    expect(ok.headers['content-type']).toContain('javascript');
    expect(ok.headers['cache-control']).toBe('no-store');
    expect((await send(scriptPath('wrong-token-1234567890'))).status).toBe(404);
    expect((await send('/__tapframe_record/')).status).toBe(404);
    expect((await send(scriptPath(TOKEN), { method: 'POST' })).status).toBe(405);
  });
});

describe('recording proxy: reports', () => {
  const body = JSON.stringify({ method: 'GET', url: 'https://api.test/' });

  it('accepts a same-origin JSON POST with the token', async () => {
    const r = await send(reportPath(TOKEN), {
      method: 'POST',
      headers: reportHeaders({ 'sec-fetch-site': 'same-origin' }),
      body,
    });
    expect(r.status).toBe(204);
    expect(reports).toEqual([{ method: 'GET', url: 'https://api.test/' }]);
  });

  it.each([
    ['a wrong token', reportPath('wrong-token-1234567890'), () => reportHeaders(), 404],
    ['no Origin', reportPath(TOKEN), () => ({ 'content-type': 'application/json' }), 403],
    [
      'another Origin',
      reportPath(TOKEN),
      () => reportHeaders({ origin: 'https://evil.test' }),
      403,
    ],
    [
      'a cross-site fetch',
      reportPath(TOKEN),
      () => reportHeaders({ 'sec-fetch-site': 'cross-site' }),
      403,
    ],
    ['a form post', reportPath(TOKEN), () => reportHeaders({ 'content-type': 'text/plain' }), 415],
  ])('refuses %s', async (_, path, headers, status) => {
    const r = await send(path, { method: 'POST', headers: headers(), body });
    expect(r.status).toBe(status);
    expect(reports).toEqual([]);
  });

  it('refuses GET, invalid JSON and oversized reports', async () => {
    expect((await send(reportPath(TOKEN))).status).toBe(405);
    expect(
      (await send(reportPath(TOKEN), { method: 'POST', headers: reportHeaders(), body: '{' }))
        .status,
    ).toBe(400);
    await proxy.close();
    proxy = await startRecordProxy({
      port: 0,
      upstreamPort,
      token: TOKEN,
      script: '',
      onReport: (r) => reports.push(r),
      maxPayloadBytes: 10,
    });
    const big = await send(reportPath(TOKEN), {
      method: 'POST',
      headers: reportHeaders(),
      body: JSON.stringify({ x: 'y'.repeat(100) }),
    });
    expect(big.status).toBe(413);
    expect(reports).toEqual([]);
  });
});

describe('recording proxy: upgrades and a missing dev server', () => {
  it('passes WebSocket upgrades through to the dev server (HMR)', async () => {
    const socket = connect(proxy.port, '127.0.0.1');
    let data = '';
    socket.on('data', (d: Buffer) => (data += d.toString()));
    socket.write(
      `GET /hot HTTP/1.1\r\nhost: 127.0.0.1:${proxy.port}\r\norigin: ${own()}\r\nconnection: Upgrade\r\nupgrade: websocket\r\n\r\n`,
    );
    await expect.poll(() => data).toContain('101 Switching Protocols');
    socket.write('ping');
    await expect.poll(() => data).toContain('echo:ping');
    const hot = seen.find((s) => s.url === '/hot')!;
    expect(hot.headers.host).toBe(`127.0.0.1:${upstreamPort}`);
    expect(hot.headers.origin).toBe(`http://127.0.0.1:${upstreamPort}`);
    socket.destroy();
  });

  it('refuses upgrades for another Host', async () => {
    const socket = connect(proxy.port, '127.0.0.1');
    let data = '';
    socket.on('data', (d: Buffer) => (data += d.toString()));
    socket.write(
      'GET /hot HTTP/1.1\r\nhost: evil.test\r\nconnection: Upgrade\r\nupgrade: websocket\r\n\r\n',
    );
    await expect.poll(() => data).toContain('403');
    socket.destroy();
  });

  it('shows a self-reloading page while the dev server is not answering', async () => {
    await new Promise<void>((done) => {
      upstream.closeAllConnections();
      upstream.close(() => done());
    });
    const page = await send('/', { headers: { accept: 'text/html' } });
    expect(page.status).toBe(503);
    expect(page.body).toContain('http-equiv="refresh"');
    expect((await send('/app.js')).status).toBe(502);
    // Reopen for afterEach.
    upstream = createServer();
    await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', () => done()));
  });
});
