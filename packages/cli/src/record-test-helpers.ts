// Test helpers for `tapframe record`: a stand-in dev server run as a real child process.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DevServerCommand } from '@tapframe/core';

export const DEV_PAGE =
  '<!doctype html><html><head><title>Dev</title></head><body><div id="root"></div></body></html>';

/**
 * Writes a tiny dev server script into `dir`: it serves DEV_PAGE on 127.0.0.1:<port> after
 * `delayMs`, prints `stand-in ready`, or exits with code 3 at once when `fail` is set.
 */
export async function standInDevServer(
  dir: string,
  opts: { delayMs?: number; fail?: boolean } = {},
): Promise<(port: number) => DevServerCommand> {
  const script = join(dir, 'dev-server.mjs');
  await writeFile(
    script,
    `import { createServer } from 'node:http';
const port = Number(process.argv[2]);
if (${opts.fail === true}) { console.error('stand-in failed to start'); process.exit(3); }
setTimeout(() => {
  createServer((req, res) => {
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(${JSON.stringify(DEV_PAGE)}); }
    else { res.writeHead(404); res.end(); }
  }).listen(port, '127.0.0.1', () => console.log('stand-in ready'));
}, ${opts.delayMs ?? 0});
`,
  );
  return (port) => ({ command: process.execPath, args: [script, String(port)] });
}
