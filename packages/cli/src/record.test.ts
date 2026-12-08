import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from './cli.js';
import type { BuildAdapter } from './commands/build.js';
import type { RecordDeps } from './commands/record.js';
import {
  assertShellSafe,
  type DevServer,
  freePort,
  needsShell,
  spawnDevServer,
  waitForDevServer,
} from './dev-server.js';
import { DEV_PAGE, standInDevServer } from './record-test-helpers.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-record-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

function streams() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    stdout: { write: (t: string) => out.push(t) },
    stderr: { write: (t: string) => err.push(t) },
    out: () => out.join(''),
    err: () => err.join(''),
  };
}

function adapter(over: Partial<BuildAdapter> = {}): BuildAdapter {
  return {
    detectProject: async () => 'expo',
    checkToolchain: async () => ({ ok: true }),
    readAppInfo: async () => ({ name: 'App', id: 'com.app', version: '1.0.0' }),
    scan: async () => [],
    build: async () => {
      throw new Error('record never builds');
    },
    ...over,
  };
}

async function cli(argv: string[], buildAdapter: BuildAdapter, record: RecordDeps = {}) {
  const s = streams();
  const code = await run(
    argv,
    { cwd: dir, stdout: s.stdout, stderr: s.stderr, env: { NO_COLOR: '1' } },
    { buildAdapter, record },
  );
  return { code, out: s.out(), err: s.err() };
}

function http(
  url: string,
  opts: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; body: string }> {
  return new Promise((done, fail) => {
    const req = request(url, { method: opts.method ?? 'GET', headers: opts.headers }, (res) => {
      let body = '';
      res.on('data', (c: Buffer) => (body += c.toString()));
      res.on('end', () => done({ status: res.statusCode ?? 0, body }));
    });
    req.on('error', fail);
    req.end(opts.body);
  });
}

/** What a page would do: load through the proxy, find the report path, post reports. */
async function actAsPage(proxyUrl: string, reports: unknown[]): Promise<void> {
  const page = await http(`${proxyUrl}/`);
  const src = /<script src="([^"]+)"><\/script>/.exec(page.body)?.[1];
  if (!src) throw new Error(`no recorder script in ${page.body}`);
  const script = await http(proxyUrl + src);
  const endpoint = /"endpoint":"([^"]+)"/.exec(script.body)![1]!;
  for (const report of reports) {
    const r = await http(proxyUrl + endpoint, {
      method: 'POST',
      headers: { origin: proxyUrl, 'content-type': 'application/json' },
      body: JSON.stringify(report),
    });
    if (r.status !== 204) throw new Error(`report refused: ${r.status} ${r.body}`);
  }
}

const SECRET = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl';
const hello = (text = '{"message":"hi"}') => ({
  method: 'GET',
  url: 'https://api.fixture.test/hello',
  status: 200,
  statusText: 'OK',
  requestHeaders: [{ name: 'authorization', value: 'Bearer abcdefghijklmnopqrstuvwxyz' }],
  responseHeaders: [
    { name: 'content-type', value: 'application/json' },
    { name: 'x-auth-token', value: 'tok-123456789' },
  ],
  content: { text, mimeType: 'application/json' },
});

/** Runs `tapframe record` with the stand-in dev server; `reports` are posted once it's ready. */
async function record(
  args: string[],
  reports: unknown[] = [hello()],
  over: Partial<BuildAdapter> = {},
) {
  const devServer = await standInDevServer(dir, { delayMs: 300 });
  let stop!: () => void;
  const stopped = new Promise<void>((done) => (stop = done));
  let pageError: unknown;
  return cli(
    ['record', '--port', String(await freePort()), '--no-open', ...args],
    adapter({ devServer: (_d, { port }) => devServer(port), ...over }),
    {
      untilStopped: () => stopped,
      onReady: (url) => {
        actAsPage(url, reports)
          .catch((e: unknown) => (pageError = e))
          .finally(stop);
      },
    },
  ).then((r) => {
    if (pageError) throw pageError;
    return r;
  });
}

const har = async (path = 'seed/network.har') =>
  JSON.parse(await readFile(join(dir, path), 'utf8')) as {
    log: {
      creator: { name: string };
      entries: { request: { url: string }; response: Record<string, unknown> }[];
    };
  };

describe('tapframe record (stand-in dev server)', () => {
  it('records listed hosts through the proxy and saves a cleaned HAR 1.2', async () => {
    const r = await record(
      ['--hosts', 'api.fixture.test'],
      [
        hello(`{"message":"hi","token":"${SECRET}"}`),
        { ...hello(), url: 'https://not-listed.test/x' },
        {
          method: 'POST',
          url: 'https://api.fixture.test/upload?sig=abc',
          skipped: 'body-unavailable',
        },
      ],
    );
    expect(r.err).not.toContain('error');
    expect(r.code).toBe(0);
    expect(r.out).toContain('Recording. Open http://127.0.0.1:');
    expect(r.out).toContain('Recorded GET https://api.fixture.test/hello → 200');
    expect(r.out).toContain('Saved 1 response to seed/network.har.');
    expect(r.out).toContain('"seed": { "network": "seed/network.har" }');
    expect(r.err).toContain('Not recorded: POST https://api.fixture.test/upload:');
    expect(r.err).toContain(
      'Removed sensitive data from the recorded network before saving: x-auth-token ×1.',
    );
    expect(r.err).toContain('Possible secret in seed/network.har');
    expect(r.err).toContain('(value not shown)');
    const text = await readFile(join(dir, 'seed', 'network.har'), 'utf8');
    for (const secret of ['tok-123456789', 'abcdefghijklmnopqrstuvwxyz', 'not-listed']) {
      expect(text).not.toContain(secret);
    }
    // A secret in a body is reported, never printed; it stays in the file (as core.pack does).
    expect(text).toContain(SECRET);
    for (const secret of [SECRET, 'tok-123456789', 'abcdefghijklmnopqrstuvwxyz'])
      expect(r.out + r.err).not.toContain(secret);
    const doc = await har();
    expect(doc.log.creator.name).toBe('tapframe record');
    expect(doc.log.entries.map((e) => e.request.url)).toEqual(['https://api.fixture.test/hello']);
    expect((await readdir(join(dir, 'seed'))).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('writes to seed.network from the config, compacting repeated responses', async () => {
    await writeFile(
      join(dir, 'tapframe.config.json'),
      JSON.stringify({ seed: { network: 'demo/api.har' } }),
    );
    const r = await record(['--hosts', 'https://api.fixture.test'], [hello(), hello(), hello()]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Saved 3 responses to demo/api.har; 2 repeated responses left out');
    expect(r.out).not.toContain('"seed": {');
    expect((await har('demo/api.har')).log.entries).toHaveLength(1);
  });

  it('never replaces a recording without --force; --force replaces, --append adds', async () => {
    await mkdir(join(dir, 'seed'));
    const original = JSON.stringify({
      log: {
        version: '1.2',
        entries: [
          {
            request: { method: 'GET', url: 'https://api.fixture.test/old' },
            response: { status: 200 },
          },
        ],
      },
    });
    await writeFile(join(dir, 'seed', 'network.har'), original);

    const refused = await record(['--hosts', 'api.fixture.test']);
    expect(refused.code).toBe(2);
    expect(refused.err).toContain('seed/network.har already exists.');
    expect(refused.err).toContain('--append');
    expect(refused.out).not.toContain('Starting');
    expect(await readFile(join(dir, 'seed', 'network.har'), 'utf8')).toBe(original);

    const appended = await record(['--hosts', 'api.fixture.test', '--append']);
    expect(appended.code).toBe(0);
    expect(appended.out).toContain('(added to the existing ones)');
    expect((await har()).log.entries.map((e) => e.request.url)).toEqual([
      'https://api.fixture.test/old',
      'https://api.fixture.test/hello',
    ]);

    const forced = await record(['--hosts', 'api.fixture.test', '--force']);
    expect(forced.code).toBe(0);
    expect((await har()).log.entries.map((e) => e.request.url)).toEqual([
      'https://api.fixture.test/hello',
    ]);
  });

  it('writes nothing when nothing was recorded', async () => {
    const r = await record(['--hosts', 'api.fixture.test'], []);
    expect(r.code).toBe(0);
    expect(r.err).toContain("Nothing was recorded, so seed/network.har wasn't changed.");
    await expect(readdir(join(dir, 'seed'))).rejects.toThrow();
  });

  it('Ctrl+C while the dev server starts stops it; nothing is written', async () => {
    const slow = await standInDevServer(dir, { delayMs: 60_000 });
    const started = Date.now();
    const r = await cli(
      ['record', '--hosts', 'api.fixture.test', '--port', String(await freePort()), '--no-open'],
      adapter({ devServer: (_d, { port }) => slow(port) }),
      { untilStopped: () => new Promise((done) => setTimeout(done, 300)) },
    );
    expect(r.code).toBe(0);
    expect(r.out).toContain('Stopped before the dev server was ready; nothing was recorded.');
    expect(Date.now() - started).toBeLessThan(15_000);
    await expect(readdir(join(dir, 'seed'))).rejects.toThrow();
  });

  it('saves what was recorded when the dev server stops by itself', async () => {
    const devServer = await standInDevServer(dir, { delayMs: 100 });
    let spawned: DevServer | undefined;
    const r = await cli(
      ['record', '--hosts', 'api.fixture.test', '--port', String(await freePort()), '--no-open'],
      adapter({ devServer: (_d, { port }) => devServer(port) }),
      {
        untilStopped: () => new Promise(() => undefined),
        // The dev server quits by itself (on Windows it gets the console's Ctrl+C too).
        onReady: (url) => void actAsPage(url, [hello()]).then(() => process.kill(spawned!.pid!)),
        spawn: (cmd, cwd, onLine) => (spawned = spawnDevServer(cmd, cwd, onLine)),
      },
    );
    expect(r.code).toBe(0);
    expect(r.err).toContain('The dev server stopped; saving what was recorded.');
    expect((await har()).log.entries).toHaveLength(1);
  });

  it('exit 5 with the dev server’s last lines when it stops before it is ready', async () => {
    const failing = await standInDevServer(dir, { fail: true });
    const r = await cli(
      ['record', '--hosts', 'api.fixture.test', '--port', String(await freePort()), '--no-open'],
      adapter({ devServer: (_d, { port }) => failing(port) }),
    );
    expect(r.code).toBe(5);
    expect(r.err).toContain('stopped before it was ready (exit code 3)');
    expect(r.err).toContain('stand-in failed to start');
  });
});

describe('tapframe record: arguments and checks before anything starts', () => {
  const noDevServer = () => {
    throw new Error('must not start');
  };

  it.each([
    [['record'], '--hosts: is required.'],
    [['record', '--hosts', '*.example.com'], 'wildcards'],
    [['record', '--hosts'], '--hosts: needs a value.'],
    [['record', '--hosts', 'a.test', '--force', '--append'], "--append: can't be combined"],
    [['record', '--hosts', 'a.test', '--port', 'x'], "--port: 'x' isn't a port."],
    [['record', '--hosts', 'a.test', '--out', 'x'], '--out: unknown option'],
  ])('%j exits 2', async (argv, message) => {
    const r = await cli(argv, adapter({ devServer: noDevServer }));
    expect(r.code).toBe(2);
    expect(r.err).toContain(message);
  });

  it('refuses a seed.network outside the project (exit 2)', async () => {
    await writeFile(
      join(dir, 'tapframe.config.json'),
      JSON.stringify({ seed: { network: '../x.har' } }),
    );
    const r = await cli(['record', '--hosts', 'a.test'], adapter({ devServer: noDevServer }));
    expect(r.code).toBe(2);
    expect(r.err).toContain('seed.network: "../x.har" must be a path inside the project.');
  });

  it('exit 3 without a project or without dev server support; exit 4 without the toolchain', async () => {
    const none = await cli(
      ['record', '--hosts', 'a.test'],
      adapter({ detectProject: async () => false }),
    );
    expect(none.code).toBe(3);
    const unsupported = await cli(['record', '--hosts', 'a.test'], adapter());
    expect(unsupported.code).toBe(3);
    expect(unsupported.err).toContain("can't start a Expo dev server");
    const toolchain = await cli(
      ['record', '--hosts', 'a.test'],
      adapter({
        devServer: noDevServer,
        checkToolchain: async () => ({ ok: false, message: 'Flutter SDK not found.' }),
      }),
    );
    expect(toolchain.code).toBe(4);
    expect(toolchain.err).toContain('Flutter SDK not found.');
  });

  it('a taken proxy port is exit 2 naming the proxy', async () => {
    const devServer = await standInDevServer(dir);
    const blocker = await (await import('./serve.js')).listen(async () => undefined, 0);
    try {
      const r = await cli(
        ['record', '--hosts', 'a.test', '--port', String(blocker.port), '--no-open'],
        adapter({ devServer: (_d, { port }) => devServer(port) }),
      );
      expect(r.code).toBe(2);
      expect(r.err).toContain('(the recording proxy) is already in use');
    } finally {
      await blocker.close();
    }
  });

  it('--help lists the options', async () => {
    const r = await cli(['record', '--help'], adapter());
    expect(r.code).toBe(0);
    for (const flag of ['--hosts', '--port', '--force', '--append', '--no-open'])
      expect(r.out).toContain(flag);
  });
});

describe('dev server process', () => {
  it('runs .cmd/.bat commands through a shell on Windows only, with checked arguments', () => {
    expect(needsShell('npx', 'win32')).toBe(true);
    expect(needsShell('C:\\node\\node.exe', 'win32')).toBe(false);
    expect(needsShell('npx', 'linux')).toBe(false);
    expect(() =>
      assertShellSafe({ command: 'npx', args: ['expo', 'start', '--port', '19000'] }),
    ).not.toThrow();
    for (const bad of ['a&b', 'a|b', '"x"', 'a b', '%PATH%', '$(x)', 'a>b'])
      expect(() => assertShellSafe({ command: 'npx', args: [bad] })).toThrow(/unsafe/);
  });

  it('waits until it answers, then stops it', async () => {
    const port = await freePort();
    const dev = spawnDevServer((await standInDevServer(dir, { delayMs: 200 }))(port), dir);
    expect(await waitForDevServer(port, dev.exited, { timeoutMs: 20_000, intervalMs: 50 })).toEqual(
      {
        kind: 'ready',
      },
    );
    const page = await http(`http://127.0.0.1:${port}/`);
    expect(page.body).toBe(DEV_PAGE);
    await dev.stop();
    await dev.stop();
    await expect(http(`http://127.0.0.1:${port}/`)).rejects.toThrow();
    expect(dev.lastLines()).toContain('stand-in ready');
  });

  it('reports an early exit and a timeout', async () => {
    const port = await freePort();
    const failed = spawnDevServer((await standInDevServer(dir, { fail: true }))(port), dir);
    expect(
      await waitForDevServer(port, failed.exited, { timeoutMs: 20_000, intervalMs: 50 }),
    ).toEqual({
      kind: 'exited',
      code: 3,
    });
    const slow = spawnDevServer((await standInDevServer(dir, { delayMs: 60_000 }))(port), dir);
    expect(await waitForDevServer(port, slow.exited, { timeoutMs: 300, intervalMs: 50 })).toEqual({
      kind: 'timeout',
    });
    await slow.stop();
  });
});
