// A tiny static server for the acceptance page: serves this folder (index.html and dist/) on
// http://localhost:5173. Any static server works; this one only exists so nothing extra needs
// installing. GET/HEAD only, files under this folder only.
//
//   node examples/acceptance/serve.mjs [--port 5173]
//
// The page's players use http://localhost:4281 as their runtime origin: run `tapframe serve-runtime`
// in another terminal.
/* global console */
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';

const root = import.meta.dirname;
const flag = process.argv.indexOf('--port');
const port = Number(flag > -1 ? process.argv[flag + 1] : (process.env.PORT ?? 5173));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.tapframe': 'application/zip',
};

/** The file for a URL path, or null when it would leave this folder. */
function fileFor(urlPath) {
  let path;
  try {
    path = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (path.includes('\0') || path.includes('\\')) return null;
  const file = resolve(root, `.${path.endsWith('/') ? `${path}index.html` : path}`);
  const rel = relative(root, file);
  return rel === '' || rel.startsWith('..') || rel.split(sep).includes('..') ? null : file;
}

async function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  const file = fileFor(new URL(req.url ?? '/', 'http://localhost').pathname);
  try {
    if (!file || !(await stat(file)).isFile()) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-length': body.length,
      'cache-control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}

/** Listens on one loopback address; loopback only, so the page isn't reachable from the network. */
const listen = (host) =>
  new Promise((done, fail) => {
    const server = createServer((req, res) => void handle(req, res));
    server.once('error', fail);
    server.listen(port, host, () => done(server));
  });

const servers = [];
try {
  servers.push(await listen('127.0.0.1'));
} catch (error) {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Stop whatever uses it, or pass --port <n>.`
      : `Couldn't listen on port ${port}: ${error.message}`,
  );
  process.exit(2);
}
// IPv6 loopback too, so http://localhost works where it resolves to ::1 first. Optional.
await listen('::1').then(
  (server) => servers.push(server),
  () => undefined,
);

console.log(`Acceptance page: http://localhost:${port}/  (serving ${join(root)})`);
console.log('Runtime origin:  http://localhost:4281 (start it with `tapframe serve-runtime`)');
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    for (const server of servers) server.close();
    process.exit(0);
  });
}
