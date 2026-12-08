import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { injectClientHtml, pack, type ModuleReport } from '@tapframe/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { run } from './cli.js';
import type { BuildAdapter } from './commands/build.js';
import { DEMO_PATH, startPreview, type ServeDeps } from './commands/preview.js';
import { createLogger } from './logger.js';
import { listen, parsePort, resolveUnder, runtimeHeaders, staticHandler } from './serve.js';

let dir: string;
let runtimeDir: string;
let playgroundDir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-preview-'));
  runtimeDir = join(dir, 'assets', 'runtime');
  playgroundDir = join(dir, 'assets', 'playground');
  await write(join(runtimeDir, 'runtime.html'), '<!doctype html><title>runtime</title>');
  await write(join(runtimeDir, 'runtime.js'), 'void 0');
  await write(join(runtimeDir, 'sw.js'), 'void 0');
  await write(join(runtimeDir, '__tapframe', 'client.js'), 'void 0');
  await write(join(dir, 'secret.txt'), 'outside');
  await write(
    join(playgroundDir, 'index.html'),
    '<tap-frame id="player" runtime-origin="http://localhost:4281"></tap-frame>',
  );
  await write(join(playgroundDir, 'player.js'), 'void 0');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const write = async (path: string, content: string | Uint8Array) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
};

/** A small valid .tapframe, packed by core. */
async function demoFile(path = join(dir, 'demo.tapframe')) {
  const { data } = pack({
    manifest: {
      format: 1,
      id: 'com.example.preview',
      name: 'Preview',
      version: '1.0.0',
      buildId: '01HF7YAT00ABCDEFGHJKMNPQRS',
      createdAt: '2026-11-26T10:00:00.000Z',
      cliVersion: '0.0.0',
      framework: 'expo',
      runtime: 'web',
      entry: 'app/index.html',
      basePath: '/app/',
      device: { preset: 'pixel-8' },
      platformLook: 'android',
      statusBar: { style: 'dark-content', background: '#ffffff' },
      shims: {},
    },
    files: new Map([['app/index.html', new TextEncoder().encode(injectClientHtml('<h1>Hi</h1>'))]]),
  });
  await write(path, data);
  return { path, data };
}

/** A port nothing listens on right now. */
const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => done(port));
    });
  });

function streams() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: {
      cwd: dir,
      stdout: { write: (t: string) => out.push(t) },
      stderr: { write: (t: string) => err.push(t) },
      env: {},
    },
    out: () => out.join(''),
    err: () => err.join(''),
  };
}
const quietLog = () => createLogger(streams().io);

describe('runtime origin server: headers (spec › Hosting)', () => {
  it('runtime.html may be framed anywhere (frame-ancestors *, no X-Frame-Options); sw.js and the rest are no-cache', async () => {
    const server = await listen(staticHandler({ root: runtimeDir, headers: runtimeHeaders }), 0);
    try {
      const html = await fetch(`${server.url}/runtime.html?v=0.0.0`);
      expect(html.status).toBe(200);
      expect(html.headers.get('content-security-policy')).toBe('frame-ancestors *');
      expect(html.headers.get('x-frame-options')).toBeNull();
      expect(html.headers.get('content-type')).toBe('text/html; charset=utf-8');

      const sw = await fetch(`${server.url}/sw.js`);
      expect(sw.headers.get('cache-control')).toBe('no-cache');
      expect(sw.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
      expect(sw.headers.get('content-security-policy')).toBeNull();

      const client = await fetch(`${server.url}/__tapframe/client.js`);
      expect(client.status).toBe(200);
      expect(client.headers.get('cache-control')).toBe('no-cache');
      expect(client.headers.get('x-content-type-options')).toBe('nosniff');
      // Revalidation with the ETag.
      const again = await fetch(`${server.url}/__tapframe/client.js`, {
        headers: { 'if-none-match': client.headers.get('etag')! },
      });
      expect(again.status).toBe(304);
    } finally {
      await server.close();
    }
  });

  it('GET/HEAD only; nothing outside the folder; missing files 404', async () => {
    const server = await listen(staticHandler({ root: runtimeDir, headers: runtimeHeaders }), 0);
    try {
      const head = await fetch(`${server.url}/runtime.js`, { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect(await head.text()).toBe('');
      expect((await fetch(`${server.url}/runtime.js`, { method: 'POST' })).status).toBe(405);
      for (const path of [
        '/nope.js',
        '/../secret.txt',
        '/..%2Fsecret.txt',
        '/%2e%2e/secret.txt',
        '/..%5csecret.txt',
        '/%00',
        '/%E0%A4%A',
      ]) {
        const r = await fetch(`${server.url}${path}`);
        expect(r.status, path).toBe(404);
        expect(await r.text()).not.toContain('outside');
      }
    } finally {
      await server.close();
    }
  });

  it('listens on loopback only; a taken port is exit 2 with a fix', async () => {
    const server = await listen(staticHandler({ root: runtimeDir }), 0);
    try {
      expect(server.url).toMatch(/^http:\/\/localhost:\d+$/);
      await expect(listen(staticHandler({ root: runtimeDir }), server.port)).rejects.toMatchObject({
        exitCode: 2,
        message: `Port ${server.port} is already in use.`,
      });
    } finally {
      await server.close();
    }
  });

  it('resolveUnder and parsePort', () => {
    expect(resolveUnder(runtimeDir, '/runtime.html')).toBe(join(runtimeDir, 'runtime.html'));
    expect(resolveUnder(runtimeDir, '/')).toBe(join(runtimeDir, 'index.html'));
    expect(resolveUnder(runtimeDir, '/../x')).toBeNull();
    expect(resolveUnder(runtimeDir, '/a%5c..%5c..%5cx')).toBeNull();
    expect(parsePort('4280')).toBe(4280);
    for (const bad of ['0', '65536', 'abc', '42.5', '-1', ''])
      expect(() => parsePort(bad)).toThrow(/isn't a port/);
  });
});

describe('startPreview', () => {
  it('serves the playground (runtime-origin pointed at the runtime), the demo file and player.js', async () => {
    const { data } = await demoFile();
    const preview = await startPreview(
      { projectDir: dir, cliVersion: '0.0.0', file: 'demo.tapframe', port: 0 },
      quietLog(),
      { runtimeDir, playgroundDir },
    );
    try {
      expect(preview.file).toBe(join(dir, 'demo.tapframe'));
      const page = await (await fetch(`${preview.playground.url}/`)).text();
      expect(page).toContain(`runtime-origin="${preview.runtime.url}"`);
      expect(page).not.toContain('localhost:4281"');
      const demo = await fetch(`${preview.playground.url}${DEMO_PATH}`);
      expect(demo.headers.get('content-type')).toBe('application/zip');
      expect(new Uint8Array(await demo.arrayBuffer())).toEqual(data);
      expect((await fetch(`${preview.playground.url}/player.js`)).status).toBe(200);
      // The runtime is a different origin, with its headers.
      expect(preview.runtime.url).not.toBe(preview.playground.url);
      const html = await fetch(`${preview.runtime.url}/runtime.html`);
      expect(html.headers.get('content-security-policy')).toBe('frame-ancestors *');
    } finally {
      await preview.close();
    }
  });

  it('without --file it builds first and serves the built file', async () => {
    const built = join(dir, 'dist', 'app.tapframe');
    const { data } = await demoFile(built);
    const buildAdapter: BuildAdapter = {
      detectProject: async () => 'expo',
      assertExpoInstalled: () => {},
      checkToolchain: async () => ({ ok: true }),
      readAppInfo: async () => ({ name: 'A', id: 'com.a', version: '1' }),
      scan: async (): Promise<ModuleReport[]> => [],
      build: async (ctx) => {
        const webDir = join(ctx.workDir, 'out');
        await write(join(webDir, 'index.html'), '<html><head></head><body>hi</body></html>');
        return { webDir };
      },
    };
    await write(join(dir, 'package.json'), '{"dependencies":{"expo":"1"}}');
    const preview = await startPreview(
      { projectDir: dir, cliVersion: '0.0.0', port: 0 },
      quietLog(),
      {
        runtimeDir,
        playgroundDir,
        buildAdapter,
      },
    );
    try {
      expect(preview.file).toMatch(/com\.a-1-[0-9a-z]{8}\.tapframe$/);
      const served = new Uint8Array(
        await (await fetch(`${preview.playground.url}${DEMO_PATH}`)).arrayBuffer(),
      );
      expect(served).toEqual(new Uint8Array(await readFile(preview.file)));
      expect(served).not.toEqual(data);
    } finally {
      await preview.close();
    }
  });
});

describe('tapframe preview / serve-runtime commands', () => {
  const deps = (extra: Partial<ServeDeps> = {}): ServeDeps => ({
    runtimeDir,
    playgroundDir,
    untilStopped: async () => {},
    ...extra,
  });

  it('--file, --port, --no-open: prints both URLs and opens nothing; without --no-open it opens the playground', async () => {
    await demoFile();
    const port = await freePort();
    const openUrl = vi.fn();
    const s = streams();
    let page = '';
    const code = await run(
      ['preview', '--file', 'demo.tapframe', '--port', String(port), '--no-open'],
      s.io,
      {
        serve: deps({
          openUrl,
          untilStopped: async () => {
            page = await (await fetch(`http://localhost:${port}/`)).text();
          },
        }),
      },
    );
    expect(code).toBe(0);
    expect(openUrl).not.toHaveBeenCalled();
    expect(s.out()).toContain(`Playground: http://localhost:${port}/`);
    expect(s.out()).toContain(`Runtime origin: http://localhost:${port + 1}`);
    expect(page).toContain(`runtime-origin="http://localhost:${port + 1}"`);

    const port2 = await freePort();
    const s2 = streams();
    expect(
      await run(['preview', '--file', 'demo.tapframe', '--port', String(port2)], s2.io, {
        serve: deps({ openUrl }),
      }),
    ).toBe(0);
    expect(openUrl).toHaveBeenCalledWith(`http://localhost:${port2}/`);
  });

  it('--device and --look pick the phone in the playground URL, without a rebuild', async () => {
    await demoFile();
    const port = await freePort();
    const openUrl = vi.fn();
    const s = streams();
    const args = ['preview', '--file', 'demo.tapframe', '--port', String(port)];
    expect(
      await run([...args, '--device', 'iphone-16', '--look', 'ios'], s.io, {
        serve: deps({ openUrl }),
      }),
    ).toBe(0);
    expect(openUrl).toHaveBeenCalledWith(`http://localhost:${port}/?device=iphone-16&look=ios`);
    expect(s.out()).toContain(`Playground: http://localhost:${port}/?device=iphone-16&look=ios`);

    const bad = streams();
    expect(await run([...args, '--device', 'nokia-3310'], bad.io, { serve: deps() })).toBe(2);
    expect(bad.err()).toContain("--device: 'nokia-3310' isn't a device preset.");
  });

  it('exit 2: missing or invalid --file, bad --port, a taken port', async () => {
    const s = streams();
    expect(
      await run(['preview', '--file', 'missing.tapframe', '--no-open'], s.io, { serve: deps() }),
    ).toBe(2);
    expect(s.err()).toContain('--file: ');
    expect(s.err()).toContain("wasn't found");

    await write(join(dir, 'bad.tapframe'), 'not a zip');
    const bad = streams();
    expect(
      await run(['preview', '--file', 'bad.tapframe', '--no-open'], bad.io, { serve: deps() }),
    ).toBe(2);
    expect(bad.err()).toContain("--file: This isn't a valid .tapframe file");

    expect(await run(['preview', '--port', 'x'], streams().io, { serve: deps() })).toBe(2);

    await demoFile();
    const blocker = await listen(staticHandler({ root: runtimeDir }), 0);
    try {
      const taken = streams();
      expect(
        await run(
          ['preview', '--file', 'demo.tapframe', '--no-open', '--port', String(blocker.port)],
          taken.io,
          { serve: deps() },
        ),
      ).toBe(2);
      expect(taken.err()).toContain(`Port ${blocker.port} (the playground) is already in use.`);
      expect(taken.err()).toContain('pass a different --port');
      // The runtime's port (--port + 1) taken: also an error, never another port.
      const runtimeTaken = streams();
      expect(
        await run(
          ['preview', '--file', 'demo.tapframe', '--no-open', '--port', String(blocker.port - 1)],
          runtimeTaken.io,
          { serve: deps() },
        ),
      ).toBe(2);
      expect(runtimeTaken.err()).toContain(
        `Port ${blocker.port} (the runtime origin, --port + 1) is already in use.`,
      );
    } finally {
      await blocker.close();
    }
  });

  it('serve-runtime --port serves only the runtime with its headers', async () => {
    const port = await freePort();
    const s = streams();
    let csp: string | null = null;
    let playground = 0;
    const code = await run(['serve-runtime', '--port', String(port)], s.io, {
      serve: deps({
        untilStopped: async () => {
          csp = (await fetch(`http://localhost:${port}/runtime.html`)).headers.get(
            'content-security-policy',
          );
          playground = (await fetch(`http://localhost:${port}/player.js`)).status;
        },
      }),
    });
    expect(code).toBe(0);
    expect(csp).toBe('frame-ancestors *');
    expect(playground).toBe(404);
    expect(s.out()).toContain(`Runtime origin: http://localhost:${port}`);
    expect(s.out()).toContain(`runtime-origin="http://localhost:${port}"`);
  });

  it('--help lists the flags', async () => {
    const preview = streams();
    await run(['preview', '--help'], preview.io);
    for (const flag of ['--file', '--open', '--port']) expect(preview.out()).toContain(flag);
    const serve = streams();
    await run(['serve-runtime', '--help'], serve.io);
    expect(serve.out()).toContain('--port');
  });
});
