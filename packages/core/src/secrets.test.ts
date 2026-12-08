import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CoreError } from './errors.js';
import { pack } from './pack.js';
import {
  detectSecrets,
  isSensitiveHeader,
  safeUrlLabel,
  sanitizeHar,
  scanStorageSeed,
  secretWarnings,
} from './secrets.js';
import { files, manifest } from './test-helpers.js';

// Fake, made-up values in the shapes real tokens have. None is a real credential.
const JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkRlbW8ifQ.c2lnbmF0dXJlLXNpZ25hdHVyZQ';
const AWS = 'AKIAABCDEFGHIJKLMNOP';
const GOOGLE = 'AIzaSyA1234567890abcdefghijklmnopqrstuv';
const GITHUB = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
const STRIPE = 'sk_live_abcdefghijklmnop1234';
const SLACK = 'xoxb-123456789012-abcdefghij';
const API_KEY = 'k3y-value-9f8e7d6c5b4a';
const COOKIE = 'session=s3cr3t-cookie-value';
const PASSWORD = 'hunter2-correct-horse';
const PATH_TOKEN = 'reset-0123456789abcdef0123456789';
const BASIC = 'Basic ZGVtbzpzM2NyM3QtcGFzc3dvcmQ=';
const PRIVATE_KEY = '-----BEGIN RSA PRIVATE KEY-----\\nMIIEow==\\n-----END RSA PRIVATE KEY-----';
const ALL_SECRETS = [
  JWT,
  AWS,
  GOOGLE,
  GITHUB,
  STRIPE,
  SLACK,
  API_KEY,
  COOKIE,
  PASSWORD,
  PATH_TOKEN,
  BASIC,
  's3cr3t',
];

function recordedHar() {
  return {
    log: {
      version: '1.2',
      entries: [
        {
          request: {
            method: 'get',
            url: `https://api.example.test/users/${PATH_TOKEN}?access_token=${JWT}&page=2`,
            headers: [
              { name: 'Authorization', value: `Bearer ${JWT}` },
              { name: 'Cookie', value: COOKIE },
              { name: 'X-Api-Key', value: API_KEY },
              { name: 'x-goog-api-key', value: GOOGLE },
              { name: 'Proxy-Authorization', value: BASIC },
              { name: 'X-Auth-Token', value: API_KEY },
              { name: 'Accept', value: 'application/json' },
              { name: 'X-Session-Id', value: 'abcdef123456' },
            ],
            cookies: [{ name: 'session', value: 's3cr3t' }],
            queryString: [
              { name: 'access_token', value: JWT },
              { name: 'page', value: '2' },
            ],
          },
          response: {
            status: 200,
            headers: [
              { name: 'Set-Cookie', value: `${COOKIE}; HttpOnly` },
              { name: 'Content-Type', value: 'application/json' },
            ],
            cookies: [{ name: 'session', value: 's3cr3t' }],
            content: {
              mimeType: 'application/json',
              text: JSON.stringify({ user: 'demo', refresh_token: `${GITHUB}`, aws: AWS }),
            },
            redirectURL: '',
          },
        },
        {
          request: {
            method: 'POST',
            url: 'https://api.example.test/login',
            headers: [{ name: 'Content-Type', value: 'application/x-www-form-urlencoded' }],
            postData: {
              mimeType: 'application/x-www-form-urlencoded',
              text: `user=demo&password=${PASSWORD}`,
            },
          },
          response: {
            status: 200,
            headers: [],
            content: {
              mimeType: 'application/json',
              encoding: 'base64',
              text: Buffer.from(
                JSON.stringify({ key: STRIPE, slack: SLACK, pem: PRIVATE_KEY }),
              ).toString('base64'),
            },
          },
        },
      ],
    },
  };
}

describe('isSensitiveHeader', () => {
  it.each([
    'Authorization',
    'authorization',
    'Proxy-Authorization',
    'Cookie',
    'Set-Cookie',
    'set-cookie2',
    'X-Api-Key',
    'x-api_key',
    'Api-Key',
    'apikey',
    'x-goog-api-key',
    'X-Auth-Token',
    'X-Access-Token',
    'x-amz-security-token',
    'X-Client-Secret',
    ' Cookie ',
  ])('strips %s', (name) => expect(isSensitiveHeader(name)).toBe(true));

  it.each(['Accept', 'Content-Type', 'X-Request-Id', 'Cache-Control', 'Keyboard', 'X-Monkey'])(
    'keeps %s',
    (name) => expect(isSensitiveHeader(name)).toBe(false),
  );
});

describe('detectSecrets', () => {
  it.each([
    [JWT, 'JWT'],
    [`Bearer ${'a'.repeat(20)}`, 'bearer token'],
    [BASIC, 'basic auth credentials'],
    ['-----BEGIN PRIVATE KEY-----', 'private key'],
    [AWS, 'AWS access key'],
    [GOOGLE, 'Google API key'],
    [GITHUB, 'GitHub token'],
    [SLACK, 'Slack token'],
    [STRIPE, 'Stripe secret key'],
    ['https://demo:pa55word@api.example.test/', 'credentials in a URL'],
    ['{"client_secret": "abcdefgh123"}', 'secret-like field "client_secret"'],
    ['{"password":"hunter2-x"}', 'secret-like field "password"'],
  ])('finds %s', (text, kind) => expect(detectSecrets(text)).toContain(kind));

  it.each([
    'hello world',
    '{"name":"Demo User","email":"demo@example.com"}',
    '{"token":"***"}',
    '{"password":"redacted"}',
    '{"token":"null"}',
    'Basic usage',
    'https://api.example.test/path',
  ])('ignores %s', (text) => expect(detectSecrets(text)).toEqual([]));
});

describe('safeUrlLabel', () => {
  it('drops the query and token-like path segments', () => {
    expect(safeUrlLabel(`https://api.example.test/users/${PATH_TOKEN}/x?token=${JWT}`)).toBe(
      'https://api.example.test/users/…/x',
    );
    expect(safeUrlLabel('https://demo:pass@api.example.test/a/b')).toBe(
      'https://api.example.test/a/b',
    );
    expect(safeUrlLabel('nope')).toBe('(invalid URL)');
    expect(safeUrlLabel(undefined)).toBe('(no URL)');
  });
});

describe('sanitizeHar', () => {
  it('removes Authorization, Cookie, Set-Cookie and API-key headers and all cookies', () => {
    const input = recordedHar();
    const { har, report } = sanitizeHar(input, 'seed/network.har');
    const [first, second] = (har as ReturnType<typeof recordedHar>).log.entries;
    expect(first!.request.headers.map((h) => h.name)).toEqual(['Accept', 'X-Session-Id']);
    expect(first!.response.headers.map((h) => h.name)).toEqual(['Content-Type']);
    expect(first!.request.cookies).toEqual([]);
    expect(first!.response.cookies).toEqual([]);
    expect(second!.request.headers.map((h) => h.name)).toEqual(['Content-Type']);
    expect(report.removedHeaders).toEqual({
      authorization: 1,
      cookie: 1,
      'x-api-key': 1,
      'x-goog-api-key': 1,
      'proxy-authorization': 1,
      'x-auth-token': 1,
      'set-cookie': 1,
    });
    expect(report.removedCookies).toBe(2);
    // The input is not changed.
    expect(input.log.entries[0]!.request.headers).toHaveLength(8);
  });

  it('keeps what replay needs: method, URL, body and status', () => {
    const { har } = sanitizeHar(recordedHar(), 'seed/network.har');
    const [first, second] = (har as ReturnType<typeof recordedHar>).log.entries;
    expect(first!.request.url).toBe(recordedHar().log.entries[0]!.request.url);
    expect(second!.request.postData).toEqual(recordedHar().log.entries[1]!.request.postData);
    expect(first!.response.content).toEqual(recordedHar().log.entries[0]!.response.content);
    expect(first!.response.status).toBe(200);
  });

  it('finds secrets in URLs, remaining headers, request bodies and response bodies', () => {
    const { report } = sanitizeHar(recordedHar(), 'seed/network.har');
    const found = report.findings.map((f) => `${f.location} | ${f.kind}`);
    const e1 = 'entry 1 (GET https://api.example.test/users/…)';
    const e2 = 'entry 2 (POST https://api.example.test/login)';
    expect(found).toEqual(
      expect.arrayContaining([
        `${e1}, URL | JWT`,
        `${e1}, URL | secret-like query parameter "access_token"`,
        `${e1}, request header | secret-like header "X-Session-Id"`,
        `${e1}, response body | GitHub token`,
        `${e1}, response body | AWS access key`,
        `${e1}, response body | secret-like field "refresh_token"`,
        `${e2}, request body | secret-like form field "password"`,
        `${e2}, response body | Stripe secret key`, // base64 body decoded
        `${e2}, response body | Slack token`,
        `${e2}, response body | private key`,
      ]),
    );
    expect(report.findings.every((f) => f.file === 'seed/network.har')).toBe(true);
    // Stripped headers are not reported as findings (they are gone).
    expect(found.some((f) => f.includes('header "Authorization"'))).toBe(false);
  });

  it('never puts a secret value in a finding or a warning', () => {
    const { report } = sanitizeHar(recordedHar(), 'seed/network.har');
    const text = [JSON.stringify(report), ...secretWarnings(report)].join('\n');
    for (const secret of ALL_SECRETS) expect(text).not.toContain(secret);
    // Not even a recognizable part of one.
    expect(text).not.toContain(JWT.slice(0, 24));
    expect(text).not.toContain(API_KEY.slice(0, 8));
  });

  it('words the warnings for tapframe record (before saving) without values', () => {
    const { report } = sanitizeHar(recordedHar(), 'seed/network.har');
    const lines = secretWarnings(report, 'record');
    expect(lines[0]).toMatch(/^Removed sensitive data from the recorded network before saving: /);
    expect(lines.at(-1)).toContain('Record again with a test account');
    expect(secretWarnings(report)[0]).toContain('before packing');
    for (const secret of ALL_SECRETS) expect(lines.join('\n')).not.toContain(secret);
  });

  it('scans other fields and files that are not a HAR', () => {
    const entry = {
      request: { method: 'GET', url: 'https://a.test/' },
      response: {},
      _webSocketMessages: [{ data: JWT }],
    };
    expect(sanitizeHar({ log: { entries: [entry] } }, 'h').report.findings[0]!.location).toBe(
      'entry 1 (GET https://a.test/), other fields',
    );
    expect(sanitizeHar({ token: JWT }, 'h').report.findings).toEqual([
      { file: 'h', location: '(whole file)', kind: 'JWT' },
      { file: 'h', location: '(whole file)', kind: 'secret-like field "token"' },
    ]);
  });

  it('lists at most 100 findings and counts the rest', () => {
    const entries = Array.from({ length: 150 }, (_, i) => ({
      request: { method: 'GET', url: `https://a.test/${i}?token=${JWT}` },
      response: {},
    }));
    const { report } = sanitizeHar({ log: { entries } }, 'h');
    expect(report.findings).toHaveLength(100);
    expect(report.moreFindings).toBeGreaterThan(100);
    expect(secretWarnings(report)).toContain(`…and ${report.moreFindings} more possible secrets.`);
  });
});

describe('scanStorageSeed', () => {
  it('finds secret-like keys and token values, without values', () => {
    const report = scanStorageSeed(
      { localStorage: { authToken: 'abc123def456', theme: 'dark' }, secureStorage: { x: JWT } },
      'seed/storage.json',
    );
    expect(report.findings).toEqual([
      { file: 'seed/storage.json', location: 'localStorage', kind: 'secret-like key "authToken"' },
      { file: 'seed/storage.json', location: 'secureStorage', kind: 'JWT' },
    ]);
    expect(JSON.stringify(report)).not.toContain('abc123def456');
  });
});

describe('pack (SEC-R3)', () => {
  const build = (har: unknown, storage = '{"localStorage":{"theme":"dark"}}') =>
    pack({
      manifest: manifest({ seed: { network: 'seed/network.har', storage: 'seed/storage.json' } }),
      files: files({
        'app/index.html': '<!doctype html>',
        'seed/network.har': typeof har === 'string' ? har : JSON.stringify(har),
        'seed/storage.json': storage,
      }),
    });

  it('packs the cleaned HAR: no sensitive header or cookie reaches the .tapframe file', () => {
    const result = build(recordedHar());
    const packed = strFromU8(unzipSync(result.data)['seed/network.har']!);
    for (const value of [COOKIE, API_KEY, GOOGLE, BASIC, 's3cr3t'])
      expect(packed).not.toContain(value);
    expect(packed).not.toMatch(/"(authorization|cookie|set-cookie|x-api-key)"/i);
    // The hash covers the cleaned bytes, so the runtime accepts the file.
    expect(result.hashes['seed/network.har']).toMatch(/^[0-9a-f]{64}$/);
    expect(result.secrets.removedHeaders.authorization).toBe(1);
  });

  it('warns about potential secrets without showing them', () => {
    const { warnings } = build(recordedHar());
    expect(warnings[0]).toBe(
      'Removed sensitive data from the recorded network before packing: authorization ×1, cookie ×1, x-api-key ×1, x-goog-api-key ×1, proxy-authorization ×1, x-auth-token ×1, set-cookie ×1, cookies ×2.',
    );
    expect(warnings).toContain(
      'Possible secret in seed/network.har, entry 1 (GET https://api.example.test/users/…), URL: JWT (value not shown).',
    );
    expect(warnings.at(-1)).toMatch(/^A \.tapframe file is public once embedded/);
    const text = warnings.join('\n');
    for (const secret of ALL_SECRETS) expect(text).not.toContain(secret);
  });

  it('scans the storage seed too', () => {
    const { warnings } = build({ log: { entries: [] } }, `{"localStorage":{"jwt":"${JWT}"}}`);
    expect(warnings).toContain(
      'Possible secret in seed/storage.json, localStorage: JWT (value not shown).',
    );
  });

  it('leaves a clean HAR byte for byte as it was, with no warnings', () => {
    const har =
      '{ "log": { "entries": [ { "request": { "method": "GET", "url": "https://a.test/x" }, "response": { "status": 200, "headers": [] } } ] } }';
    const result = build(har);
    expect(strFromU8(unzipSync(result.data)['seed/network.har']!)).toBe(har);
    expect(result.warnings).toEqual([]);
  });

  it('refuses a HAR that is not JSON (it could not be cleaned)', () => {
    try {
      build('Authorization: Bearer abc');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(CoreError);
      expect((error as CoreError).code).toBe('invalid-seed');
      expect((error as CoreError).message).not.toContain('Bearer');
    }
  });
});
