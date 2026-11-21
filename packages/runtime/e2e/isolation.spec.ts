// SEC-R1 security tests: demo storage isolation on the shared runtime origin, in 3 browsers.
//
// What is guaranteed (tested below): through the APIs an app normally uses, a demo sees only its own
// localStorage, sessionStorage, cookies and IndexedDB; the real cookie jar is never written; and a
// demo's databases are deleted when its page goes away (by client.js, or by the worker afterwards).
//
// What is NOT guaranteed (also tested, so the documentation stays true): all demos share one origin,
// so a demo that deliberately bypasses client.js can reach another open demo's data. See SECURITY.md.
import { expect, test, type Frame } from '@playwright/test';
import { demoFrame, open, waitFor } from './helpers.js';

/** Database names as the browser stores them, read from a fresh realm (a worker) that client.js doesn't patch. */
const rawDatabases = (frame: Frame) =>
  frame.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const src = 'indexedDB.databases().then((d) => postMessage(d.map((x) => x.name)))';
        const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        w.onmessage = (e) => resolve(e.data as string[]);
      }),
  );

/** Creates a database with one value, from a fresh realm, under an exact name. */
const rawCreate = (frame: Frame, name: string) =>
  frame.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        const src = `const r = indexedDB.open(${JSON.stringify(n)}, 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => { r.result.close(); postMessage('ok'); };`;
        const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        w.onmessage = () => resolve();
      }),
    name,
  );

/** In the app's own realm: write a secret through every storage API an app uses. */
const writeSecrets = (frame: Frame) =>
  frame.evaluate(async () => {
    localStorage.setItem('secret', 'A');
    sessionStorage.setItem('secret', 'A');
    document.cookie = 'token=A; path=/';
    await new Promise<void>((resolve) => {
      const r = indexedDB.open('appdb', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const tx = r.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put('A', 'secret');
        tx.oncomplete = () => resolve();
      };
    });
    return {
      cookie: document.cookie,
      viaPrototype: Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!.get!.call(
        document,
      ),
      databases: (await indexedDB.databases()).map((d) => d.name),
      cookieStore: typeof (window as unknown as { cookieStore?: unknown }).cookieStore,
    };
  });

/** In the app's own realm: read everything the other demo wrote. */
const readSecrets = (frame: Frame) =>
  frame.evaluate(async () => ({
    local: localStorage.getItem('secret'),
    session: sessionStorage.getItem('secret'),
    cookie: document.cookie,
    viaPrototype: Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!.get!.call(
      document,
    ),
    databases: (await indexedDB.databases()).map((d) => d.name),
    value: await new Promise((resolve) => {
      const r = indexedDB.open('appdb');
      r.onsuccess = () => {
        const db = r.result;
        const found = db.objectStoreNames.contains('kv');
        db.close();
        resolve(found ? 'store exists' : 'empty database');
      };
    }),
  }));

async function twoDemos(page: import('@playwright/test').Page) {
  await open(page, 'demo-a', 'demo-b');
  const a = await waitFor(page, 'demo-a', 'smoke.results');
  const b = await waitFor(page, 'demo-b', 'smoke.results');
  // Each frame must get its own session's boot data (session.js), not the other demo's.
  // Each frame gets its own session's boot data (WebKit once reused session.js across frames).
  expect(a.results!.sessionId).not.toBe(b.results!.sessionId);
  return {
    a: await demoFrame(page, 'demo-a'),
    b: await demoFrame(page, 'demo-b'),
    aSession: String(a.results!.sessionId),
    bSession: String(b.results!.sessionId),
  };
}

test('SEC-R1: a demo sees only its own localStorage, sessionStorage, cookies and IndexedDB', async ({
  page,
  context,
}) => {
  const { a, b, aSession } = await twoDemos(page);

  expect(await writeSecrets(a)).toEqual({
    cookie: 'token=A',
    viaPrototype: 'token=A', // the prototype accessor is replaced too
    databases: ['appdb'], // the session prefix is hidden from the app
    cookieStore: 'undefined',
  });
  expect(await readSecrets(b)).toEqual({
    local: null,
    session: null,
    cookie: '',
    viaPrototype: '',
    databases: [],
    value: 'empty database', // "appdb" in demo B is a different database
  });
  // Cookies never reach the browser's real jar for the runtime origin.
  expect(await context.cookies(['http://localhost:4281'])).toEqual([]);
  // On disk the database carries demo A's session prefix.
  expect(await rawDatabases(b)).toContain(`tapframe:${aSession}:appdb`);
});

test('SEC-R1: a demo whose page goes away leaves no IndexedDB data behind', async ({ page }) => {
  const { a, b, aSession } = await twoDemos(page);
  await writeSecrets(a);
  expect(await rawDatabases(b)).toContain(`tapframe:${aSession}:appdb`);
  await page.evaluate(() =>
    (window as unknown as { __remove: (n: string) => void }).__remove('demo-a'),
  );
  await expect
    .poll(() => rawDatabases(b), { timeout: 10_000 })
    .not.toContain(`tapframe:${aSession}:appdb`);
});

test('SEC-R1: the worker deletes databases of sessions with no open page, and keeps live ones', async ({
  page,
  context,
}) => {
  await open(page, 'demo-a');
  const aSession = String((await waitFor(page, 'demo-a', 'smoke.results')).results!.sessionId);
  const a = await demoFrame(page, 'demo-a');
  await writeSecrets(a);
  // A page that crashed or was killed never ran client.js's cleanup.
  await rawCreate(a, 'tapframe:ghost_0123456789abcdef:appdb');
  expect(await rawDatabases(a)).toContain('tapframe:ghost_0123456789abcdef:appdb');

  // Any runtime start runs the worker's cleanup.
  const other = await context.newPage();
  await open(other, 'demo-b');
  await waitFor(other, 'demo-b', 'smoke.results');

  const names = await rawDatabases(a);
  expect(names).not.toContain('tapframe:ghost_0123456789abcdef:appdb');
  expect(names).toContain(`tapframe:${aSession}:appdb`); // demo A is still open
});

test('SEC-R1 limitation (documented): the shared origin is not a security boundary', async ({
  page,
}) => {
  // If this test starts failing, browsers changed: update SECURITY.md SEC-R1.
  const { a, b, aSession } = await twoDemos(page);
  await writeSecrets(a);
  // A demo can script a sibling demo's frame directly: same origin.
  const leaked = await b.evaluate(() => {
    for (let i = 0; i < parent.frames.length; i++) {
      const f = parent.frames[i]!;
      if (f !== window) return f.localStorage.getItem('secret');
    }
    return null;
  });
  expect(leaked).toBe('A');
  // And a fresh realm sees every session's databases.
  expect(await rawDatabases(b)).toContain(`tapframe:${aSession}:appdb`);
});
