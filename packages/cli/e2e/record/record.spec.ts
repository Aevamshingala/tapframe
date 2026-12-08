/// <reference lib="dom" />
// M3.2 acceptance (spec › Commands › tapframe record): "the recorded HAR replays the fixture's
// request". A copy of each fixture is recorded through its real dev server (Expo: `expo start --web`,
// Flutter: `flutter run -d web-server`) with `tapframe record --hosts api.fixture.test`.
// api.fixture.test doesn't exist, so the browser's requests to it are answered by a local stand-in
// server (Playwright routing, real headers incl. Set-Cookie). The copy is then built with the
// recorded HAR and played in `tapframe preview` with every external request blocked.
// Flutter runs when `flutter` (3.50.1, the fixture's version) is on the PATH, or in
// TAPFRAME_E2E_FLUTTER_BIN; otherwise its tests are skipped.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { delimiter, join, relative, resolve } from 'node:path';
import { expect, test, type FrameLocator } from '@playwright/test';

const here = import.meta.dirname;
const cli = resolve(here, '../../dist/bin.js');
const RECORD_PORT = 4290;
const MESSAGE = 'Hello from tapframe record';
// Values the stand-in sends in headers that must never reach the HAR or the terminal.
const COOKIE_VALUE = 'cookie-value-must-not-be-saved';
const KEY_VALUE = 'k3y-value-must-not-be-saved-0123456789';

type Framework = {
  name: 'expo' | 'flutter';
  fixture: string;
  /** Top-level folders not copied (tool output). */
  skip: string[];
  testIdAttribute: string;
  /** The fixture's home screen is up in the player. */
  home: (app: FrameLocator) => Promise<void>;
  /** Minutes allowed for the dev server's first page (compile) and for the build. */
  minutes: number;
};

const FRAMEWORKS: Framework[] = [
  {
    name: 'expo',
    fixture: resolve(here, '../../../../fixtures/expo-basic'),
    skip: ['node_modules', '.expo', 'dist', '.tapframe', 'web-build'],
    testIdAttribute: 'data-testid',
    home: (app) =>
      expect(app.getByText('Tapframe Fixture', { exact: true }).first()).toBeVisible({
        timeout: 60_000,
      }),
    minutes: 5,
  },
  {
    name: 'flutter',
    fixture: resolve(here, '../../../../fixtures/flutter-basic'),
    skip: ['build', '.dart_tool', 'dist', '.tapframe'],
    // Flutter draws to a canvas; the fixture tags widgets with Semantics(identifier:).
    testIdAttribute: 'flt-semantics-identifier',
    home: (app) =>
      expect(app.getByTestId('title')).toHaveText('Tapframe Fixture', { timeout: 60_000 }),
    minutes: 8,
  },
];

/** The environment for the CLI: TAPFRAME_E2E_FLUTTER_BIN first on the PATH when set. */
function cliEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: '1' };
  const bin = process.env.TAPFRAME_E2E_FLUTTER_BIN;
  if (bin) {
    const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
    env[key] = `${bin}${delimiter}${env[key] ?? ''}`;
  }
  return env;
}

const flutterAvailable = () =>
  spawnSync('flutter', ['--version'], { env: cliEnv(), shell: true, stdio: 'ignore' }).status === 0;

let api: Server;
let apiUrl = '';
let apiHits = 0;
const children: ChildProcess[] = [];

/** Runs the CLI in `cwd`; output is collected for the assertions. */
function startCli(cwd: string, args: string[]) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: cliEnv(),
  });
  children.push(child);
  const out = { stdout: '', stderr: '' };
  child.stdout!.on('data', (c: Buffer) => (out.stdout += c.toString()));
  child.stderr!.on('data', (c: Buffer) => (out.stderr += c.toString()));
  const exited = new Promise<number | null>((done) => child.once('exit', (code) => done(code)));
  return { child, out, exited };
}

function stopAll() {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && child.pid !== undefined) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else child.kill('SIGTERM');
    }
  }
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(
  () =>
    new Promise<void>((done) => {
      api = createServer((req, res) => {
        apiHits++;
        if (req.url !== '/hello') return void res.writeHead(404).end();
        res.writeHead(200, {
          'content-type': 'application/json',
          'access-control-allow-origin': '*',
          // Readable by the page, so the CLI (not the browser) has to drop it.
          'access-control-expose-headers': 'X-Api-Key',
          'x-api-key': KEY_VALUE,
          'set-cookie': `session=${COOKIE_VALUE}; Path=/`,
        });
        res.end(JSON.stringify({ message: MESSAGE }));
      });
      api.listen(0, '127.0.0.1', () => {
        apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
        done();
      });
    }),
);

test.afterAll(async () => {
  stopAll();
  await new Promise<void>((done) => (api ? api.close(() => done()) : done()));
});

for (const fw of FRAMEWORKS) {
  test.describe(fw.name, () => {
    const project = resolve(here, `../.out/record-${fw.name}`);
    test.use({ testIdAttribute: fw.testIdAttribute });
    test.afterAll(stopAll);

    test.beforeAll(() => {
      if (fw.name === 'flutter') test.skip(!flutterAvailable(), 'Flutter is not on the PATH');
      if (fw.name === 'expo' && !existsSync(join(fw.fixture, 'node_modules'))) {
        throw new Error('fixtures/expo-basic has no node_modules. Run `npm ci` there first.');
      }
      rmSync(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      cpSync(fw.fixture, project, {
        recursive: true,
        filter: (src) => {
          const rel = relative(fw.fixture, src);
          return !fw.skip.includes(rel.split(/[\\/]/)[0]!) && rel !== join('demo', 'network.har');
        },
      });
      if (fw.name === 'expo') {
        // Like the build workspace: the copy shares the fixture's node_modules (a junction on Windows).
        symlinkSync(
          realpathSync(join(fw.fixture, 'node_modules')),
          join(project, 'node_modules'),
          'junction',
        );
      }
      if (fw.name === 'flutter') {
        // The copy sits deeper than the fixture: point its path dependency at the same package.
        const pubspec = join(project, 'pubspec.yaml');
        const dart = resolve(fw.fixture, '../../dart/tapframe_flutter').replace(/\\/g, '/');
        writeFileSync(
          pubspec,
          readFileSync(pubspec, 'utf8').replace(
            'path: ../../dart/tapframe_flutter',
            `path: ${dart}`,
          ),
        );
      }
      const config = JSON.parse(readFileSync(join(fw.fixture, 'tapframe.config.json'), 'utf8'));
      config.seed.network = 'seed/network.har';
      writeFileSync(join(project, 'tapframe.config.json'), JSON.stringify(config, null, 2));
    });

    test('records the fixture request through the dev server', async ({ page, context }) => {
      const record = startCli(project, [
        'record',
        '--hosts',
        'api.fixture.test',
        '--port',
        String(RECORD_PORT),
        '--no-open',
      ]);
      await expect
        .poll(() => record.out.stdout + (record.child.exitCode === null ? '' : record.out.stderr), {
          timeout: fw.minutes * 60_000,
          intervals: [1000],
        })
        .toMatch(/Recording\. Open|error /);
      expect(record.out.stdout, record.out.stderr).toContain('Recording. Open');

      // api.fixture.test → the stand-in, with its real headers (incl. Set-Cookie).
      await context.route('https://api.fixture.test/**', async (route) => {
        const url = apiUrl + new URL(route.request().url()).pathname;
        await route.fulfill({ response: await route.fetch({ url }) });
      });
      const hitsBefore = apiHits;
      await page.goto(`http://127.0.0.1:${RECORD_PORT}/`);
      // Expo builds its first dev bundle on this request.
      await expect(page.getByTestId('api')).toHaveText(`API: ${MESSAGE}`, {
        timeout: fw.minutes * 60_000,
      });
      await expect
        .poll(() => record.out.stdout, { timeout: 30_000 })
        .toContain('Recorded GET https://api.fixture.test/hello → 200');
      expect(apiHits).toBeGreaterThan(hitsBefore);

      // Stop as a developer on Windows can: q + Enter (Ctrl+C can't be sent to a child process).
      record.child.stdin!.write('q\n');
      expect(await record.exited, record.out.stderr).toBe(0);
      expect(record.out.stdout).toMatch(/Saved \d+ responses? to seed\/network\.har/);
      expect(record.out.stderr).toContain('Removed sensitive data from the recorded network');

      const harText = readFileSync(join(project, 'seed', 'network.har'), 'utf8');
      const har = JSON.parse(harText);
      expect(har.log.version).toBe('1.2');
      expect(har.log.creator.name).toBe('tapframe record');
      const entries = har.log.entries as {
        request: { method: string; url: string };
        response: { status: number; headers: { name: string }[]; content: { text: string } };
      }[];
      // A repeated identical response (reload, hot restart) is compacted to one.
      expect(entries).toHaveLength(1);
      expect(entries[0]!.request).toMatchObject({
        method: 'GET',
        url: 'https://api.fixture.test/hello',
      });
      expect(entries[0]!.response.status).toBe(200);
      expect(JSON.parse(entries[0]!.response.content.text)).toEqual({ message: MESSAGE });
      const names = entries[0]!.response.headers.map((h) => h.name.toLowerCase());
      expect(names).toContain('content-type');
      expect(names).not.toContain('x-api-key');
      expect(names).not.toContain('set-cookie');
      for (const secret of [COOKIE_VALUE, KEY_VALUE]) {
        expect(harText).not.toContain(secret);
        expect(record.out.stdout + record.out.stderr).not.toContain(secret);
      }

      // Never replaced without --force: a second run stops before starting a dev server.
      const again = startCli(project, ['record', '--hosts', 'api.fixture.test', '--no-open']);
      expect(await again.exited).toBe(2);
      expect(again.out.stderr).toContain('seed/network.har already exists');
      expect(readFileSync(join(project, 'seed', 'network.har'), 'utf8')).toBe(harText);
    });

    test('the recorded HAR replays in the built demo', async ({ page, context }) => {
      const out = join(project, 'dist');
      const build = spawnSync(process.execPath, [cli, 'build', '--out', out], {
        cwd: project,
        encoding: 'utf8',
        env: cliEnv(),
        timeout: fw.minutes * 60_000,
      });
      expect(build.status, build.stderr).toBe(0);
      const file = join(
        out,
        readdirSync(out).find((name) => name.endsWith('.tapframe'))!,
      );
      const preview = startCli(project, ['preview', '--no-open', '--file', file]);
      await expect
        .poll(() => preview.out.stdout, { timeout: 60_000 })
        .toContain('Playground: http://localhost:4280/');

      const external: string[] = [];
      await context.route(
        (url) => url.protocol.startsWith('http') && !/^localhost:428[01]$/.test(url.host),
        (route) => {
          external.push(route.request().url());
          return route.abort();
        },
      );
      const hitsBefore = apiHits;
      await page.goto('http://localhost:4280/');
      await page.locator('#p0 .play').click();
      const app = page.frameLocator('#p0 iframe');
      await fw.home(app);
      await expect(app.getByTestId('api')).toHaveText(`API: ${MESSAGE}`);
      expect(external).toEqual([]);
      expect(apiHits).toBe(hitsBefore);
      stopAll();
    });
  });
}
