// Player E2E servers, laid out like `tapframe preview`: the playground on :4280 (with player.js,
// fixtures and test pages next to it), the runtime on :4281, on :4283 a page that never answers
// (no runtime.ready), and on :4284 the runtime as a browser that blocks service workers in frames
// would run it: framed by the player page, runtime.html only reports sw-unavailable.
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

function serve(port, resolve, headersFor = () => ({})) {
  createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname)
      .replace(/^([/\\])+/, '')
      .replace(/\\/g, '/');
    const file = resolve(path, req);
    if (!file) return res.writeHead(404).end('not found');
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

const inside = (root, path) => {
  const file = join(root, path);
  return file.startsWith(root) ? file : null;
};
const playground = join(here, '..', '..', '..', 'apps', 'playground');
const runtime = join(here, '..', '..', 'runtime', 'dist');

serve(4280, (path) => {
  if (path === '' || path === 'index.html') return join(playground, 'index.html');
  if (path === 'player.js') return join(here, '..', 'dist', 'player.js');
  if (path.startsWith('.out/') || path.startsWith('pages/')) return inside(here, path);
  return null;
});
serve(
  4281,
  (path) => inside(runtime, path || 'runtime.html'),
  (path) => (path === 'runtime.html' ? { 'content-security-policy': 'frame-ancestors *' } : {}),
);
serve(
  4284,
  (path, req) => {
    const framedByPlayer =
      req.headers['sec-fetch-dest'] === 'iframe' && req.headers['sec-fetch-site'] !== 'same-origin';
    if ((path === '' || path === 'runtime.html') && framedByPlayer)
      return join(here, 'pages', 'sw-blocked.html');
    return inside(runtime, path || 'runtime.html');
  },
  (path) => (path === 'runtime.html' ? { 'content-security-policy': 'frame-ancestors *' } : {}),
);
createServer((req, res) =>
  res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><p>silent</p>'),
).listen(4283);
