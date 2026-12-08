import { describe, expect, it, vi } from 'vitest';
import { KEPT_REQUEST_HEADERS } from './har-record.js';
import { recorderScript } from './recorder-script.js';

const ENDPOINT = '/__tapframe_record/tok/report';
const ORIGIN = 'http://127.0.0.1:4290';

type Fetch = (input: unknown, init?: RequestInit) => Promise<unknown>;

/** Runs the script against a fake window (same realm, so instanceof checks behave as in a page). */
function page(appFetch: Fetch, opts: { maxBody?: number; XHR?: unknown } = {}) {
  const reports: Record<string, unknown>[] = [];
  const window: Record<string, unknown> = {
    fetch: (input: unknown, init?: RequestInit) => {
      if (input === ENDPOINT) {
        expect(init?.method).toBe('POST');
        expect(init?.credentials).toBe('same-origin');
        reports.push(JSON.parse(String(init?.body)));
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return appFetch(input, init);
    },
    XMLHttpRequest: opts.XHR,
  };
  const location = { href: `${ORIGIN}/home`, origin: ORIGIN };
  const source = recorderScript({
    endpoint: ENDPOINT,
    hosts: ['api.test', 'https://auth.test'],
    maxBody: opts.maxBody ?? 1024 * 1024,
    keepRequestHeaders: KEPT_REQUEST_HEADERS,
  });
  const run = () => new Function('window', 'location', source)(window, location);
  run();
  return { window, reports, run, fetch: window.fetch as Fetch };
}

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', 'x-request-id': 'r1' },
    ...init,
  });

describe('recorder script: fetch', () => {
  it('reports a listed request; the app still reads the whole body', async () => {
    const p = page(async () => json({ message: 'hi' }));
    const res = (await p.fetch('https://api.test/hello?x=1', {
      headers: { accept: 'application/json', authorization: 'Bearer secret-token-value' },
    })) as Response;
    expect(await res.json()).toEqual({ message: 'hi' });
    await vi.waitFor(() => expect(p.reports).toHaveLength(1));
    const r = p.reports[0]!;
    expect(r).toMatchObject({
      method: 'GET',
      url: 'https://api.test/hello?x=1',
      status: 200,
      statusText: '',
      requestHeaders: [{ name: 'accept', value: 'application/json' }],
      content: { text: '{"message":"hi"}', mimeType: 'application/json' },
    });
    expect(r.responseHeaders).toEqual(
      expect.arrayContaining([{ name: 'x-request-id', value: 'r1' }]),
    );
    expect(JSON.stringify(r)).not.toContain('secret-token-value');
    expect(typeof r.startedDateTime).toBe('string');
    expect(r.postData).toBeUndefined();
  });

  it('ignores hosts that are not listed and the page’s own origin', async () => {
    const p = page(async () => json({}));
    await p.fetch('https://other.test/x');
    await p.fetch('/local');
    await p.fetch(`${ORIGIN}/api`);
    await p.fetch('http://auth.test/x'); // the origin entry is https only
    await p.fetch('https://auth.test/x');
    await vi.waitFor(() => expect(p.reports).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 20));
    expect(p.reports.map((r) => r.url)).toEqual(['https://auth.test/x']);
  });

  it('records request bodies: strings, URLSearchParams, bytes and Request objects', async () => {
    const p = page(async () => json({ ok: true }));
    await p.fetch('https://api.test/a', {
      method: 'post',
      body: '{"u":1}',
      headers: { 'content-type': 'application/json' },
    });
    await p.fetch('https://api.test/b', { method: 'PUT', body: new URLSearchParams({ q: 'x y' }) });
    await p.fetch('https://api.test/c', {
      method: 'POST',
      body: new TextEncoder().encode('bytes'),
    });
    await p.fetch(new Request('https://api.test/d', { method: 'PATCH', body: 'from-request' }));
    await vi.waitFor(() => expect(p.reports).toHaveLength(4));
    const byUrl = Object.fromEntries(p.reports.map((r) => [r.url, r]));
    expect(byUrl['https://api.test/a']).toMatchObject({
      method: 'POST',
      postData: { mimeType: 'application/json', text: '{"u":1}' },
    });
    expect(byUrl['https://api.test/b']!.postData).toMatchObject({ text: 'q=x+y' });
    expect(byUrl['https://api.test/c']!.postData).toMatchObject({ text: 'bytes' });
    expect(byUrl['https://api.test/d']).toMatchObject({
      method: 'PATCH',
      postData: { text: 'from-request' },
    });
  });

  it('skips bodies replay cannot match (multipart, streams)', async () => {
    const p = page(async () => json({}));
    const form = new FormData();
    form.set('f', 'v');
    await p.fetch('https://api.test/upload', { method: 'POST', body: form });
    await vi.waitFor(() => expect(p.reports).toHaveLength(1));
    expect(p.reports[0]).toEqual({
      method: 'POST',
      url: 'https://api.test/upload',
      skipped: 'body-unavailable',
    });
  });

  it('sends binary responses as base64 and text as text', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 0, 255]);
    const p = page(async (input) =>
      String(input).endsWith('.png')
        ? new Response(png, { headers: { 'content-type': 'image/png' } })
        : new Response('plain é', { headers: { 'content-type': 'text/plain; charset=utf-8' } }),
    );
    await (await (p.fetch('https://api.test/i.png') as Promise<Response>)).arrayBuffer();
    await p.fetch('https://api.test/t');
    await vi.waitFor(() => expect(p.reports).toHaveLength(2));
    const byUrl = Object.fromEntries(p.reports.map((r) => [r.url, r]));
    expect(byUrl['https://api.test/i.png']!.content).toEqual({
      text: Buffer.from(png).toString('base64'),
      encoding: 'base64',
      mimeType: 'image/png',
    });
    expect(byUrl['https://api.test/t']!.content).toMatchObject({ text: 'plain é' });
  });

  it('reports too-large, opaque and failed requests as skipped; the app sees the same outcome', async () => {
    const p = page(
      async (input) => {
        const url = String(input);
        if (url.endsWith('/big')) return new Response('x'.repeat(50));
        if (url.endsWith('/opaque')) return { type: 'opaque', status: 0 };
        throw new TypeError('Failed to fetch');
      },
      { maxBody: 10 },
    );
    await p.fetch('https://api.test/big');
    await p.fetch('https://api.test/opaque');
    await expect(p.fetch('https://api.test/down')).rejects.toThrow('Failed to fetch');
    await vi.waitFor(() => expect(p.reports).toHaveLength(3));
    const skipped = Object.fromEntries(p.reports.map((r) => [r.url, r.skipped]));
    expect(skipped).toEqual({
      'https://api.test/big': 'too-large',
      'https://api.test/opaque': 'opaque',
      'https://api.test/down': 'network-error',
    });
  });

  it('wraps only once when the script runs again', async () => {
    const p = page(async () => json({}));
    const wrapped = p.window.fetch;
    p.run();
    expect(p.window.fetch).toBe(wrapped);
    await p.fetch('https://api.test/once');
    await vi.waitFor(() => expect(p.reports).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 20));
    expect(p.reports).toHaveLength(1);
  });
});

/** A minimal XMLHttpRequest: `send` answers on the next tick from `responses`. */
function fakeXhr(
  responses: Record<string, { status: number; type?: string; body: unknown; headers?: string }>,
) {
  return class FakeXhr {
    status = 0;
    statusText = '';
    responseType = '';
    response: unknown = null;
    responseText = '';
    private url = '';
    private listeners: (() => void)[] = [];
    private headers = '';
    open(_method: string, url: string) {
      this.url = url;
    }
    setRequestHeader() {}
    addEventListener(name: string, fn: () => void) {
      if (name === 'loadend') this.listeners.push(fn);
    }
    getResponseHeader(name: string) {
      const line = this.headers.split('\r\n').find((l) => l.toLowerCase().startsWith(`${name}:`));
      return line ? line.slice(line.indexOf(':') + 1).trim() : null;
    }
    getAllResponseHeaders() {
      return this.headers;
    }
    send() {
      setTimeout(() => {
        const r = responses[this.url];
        if (r) {
          this.status = r.status;
          this.statusText = 'OK';
          this.headers = r.headers ?? '';
          this.response = r.body;
          if (typeof r.body === 'string') this.responseText = r.body;
        }
        for (const fn of this.listeners) fn();
      }, 0);
    }
  };
}

describe('recorder script: XMLHttpRequest', () => {
  it('reports text and arraybuffer responses, with kept request headers and the body', async () => {
    const XHR = fakeXhr({
      'https://api.test/t': {
        status: 200,
        body: '{"a":1}',
        headers: 'content-type: application/json\r\nx-one: 1\r\n',
      },
      'https://api.test/b': {
        status: 201,
        body: new Uint8Array([0, 1, 2]).buffer,
        headers: 'content-type: application/octet-stream\r\n',
      },
    });
    const p = page(async () => json({}), { XHR });
    const Ctor = p.window.XMLHttpRequest as new () => {
      open(m: string, u: string): void;
      setRequestHeader(n: string, v: string): void;
      send(b?: unknown): void;
      responseType: string;
    };
    const t = new Ctor();
    t.open('post', 'https://api.test/t');
    t.setRequestHeader('Content-Type', 'application/json');
    t.setRequestHeader('Authorization', 'Bearer nope-nope-nope-nope');
    t.send('{"q":2}');
    const b = new Ctor();
    b.responseType = 'arraybuffer';
    b.open('GET', 'https://api.test/b');
    b.send(new Uint8Array(0));
    const ignored = new Ctor();
    ignored.open('GET', 'https://nope.test/');
    ignored.send();
    await vi.waitFor(() => expect(p.reports).toHaveLength(2));
    const byUrl = Object.fromEntries(p.reports.map((r) => [r.url, r]));
    expect(byUrl['https://api.test/t']).toMatchObject({
      method: 'POST',
      status: 200,
      requestHeaders: [{ name: 'content-type', value: 'application/json' }],
      postData: { mimeType: 'application/json', text: '{"q":2}' },
      responseHeaders: [
        { name: 'content-type', value: 'application/json' },
        { name: 'x-one', value: '1' },
      ],
      content: { text: '{"a":1}', mimeType: 'application/json' },
    });
    expect(byUrl['https://api.test/b']).toMatchObject({
      status: 201,
      postData: { text: '' },
      content: { text: 'AAEC', encoding: 'base64' },
    });
    expect(JSON.stringify(p.reports)).not.toContain('nope-nope');
  });

  it('reports a failed request (status 0) as skipped', async () => {
    const p = page(async () => json({}), { XHR: fakeXhr({}) });
    const Ctor = p.window.XMLHttpRequest as new () => {
      open(m: string, u: string): void;
      send(): void;
    };
    const x = new Ctor();
    x.open('GET', 'https://api.test/down');
    x.send();
    await vi.waitFor(() => expect(p.reports).toHaveLength(1));
    expect(p.reports[0]).toEqual({
      method: 'GET',
      url: 'https://api.test/down',
      skipped: 'network-error',
    });
  });
});
