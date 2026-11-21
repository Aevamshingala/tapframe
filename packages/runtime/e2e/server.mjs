// Smoke-test servers: a host page on :4280, the runtime origin on :4281 (spec › Hosting headers),
// and a stand-in "real API" on :4282 that reports which credentials reached it.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { URL } from 'node:url';

const here = import.meta.dirname;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
};

function serveDir(root, port, headersFor) {
  createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname).replace(/^([/\\])+/, '');
    const file = join(root, path || 'index.html');
    if (!file.startsWith(root)) return res.writeHead(403).end();
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': types[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
        ...headersFor(path),
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  }).listen(port);
}

serveDir(here, 4280, () => ({}));
serveDir(join(here, '..', 'dist'), 4281, (path) =>
  path === 'runtime.html' ? { 'content-security-policy': 'frame-ancestors *' } : {},
);

createServer((req, res) => {
  // Accepts credentialed CORS, so a cookie would reach it if the runtime ever sent one.
  res.writeHead(200, {
    'content-type': 'application/json',
    'access-control-allow-origin': req.headers.origin ?? '*',
    'access-control-allow-credentials': 'true',
  });
  res.end(
    JSON.stringify({
      fresh: true,
      cookie: req.headers.cookie ?? null,
      referer: req.headers.referer ?? null,
    }),
  );
}).listen(4282);
