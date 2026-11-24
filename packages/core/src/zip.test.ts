import { readFileSync } from 'node:fs';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CoreError } from './errors.js';
import { pack, unpack } from './pack.js';
import { files, manifest } from './test-helpers.js';
import { readZip, readZipDirectory, ZIP_LIMITS } from './zip.js';

const MB = 1024 * 1024;

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof CoreError ? error.code : `not CoreError: ${String(error)}`;
  }
  return undefined;
}

function messageOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  return '';
}

/** Offset of the central directory header for `name`. */
function centralHeader(data: Uint8Array, name: string): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let at = 0; at + 46 <= data.byteLength; at++) {
    if (view.getUint32(at, true) !== 0x02014b50) continue;
    const length = view.getUint16(at + 28, true);
    if (new TextDecoder().decode(data.subarray(at + 46, at + 46 + length)) === name) return at;
  }
  throw new Error(`no central header for ${name}`);
}

/** Copy of `data` with the declared uncompressed size of `name` changed (central + local header). */
function withDeclaredSize(data: Uint8Array, name: string, size: number): Uint8Array {
  const copy = data.slice();
  const view = new DataView(copy.buffer);
  const central = centralHeader(copy, name);
  view.setUint32(central + 24, size, true);
  view.setUint32(view.getUint32(central + 42, true) + 22, size, true);
  return copy;
}

const text = 'hello hello hello hello hello hello '.repeat(200);
const small = () =>
  zipSync({ 'manifest.json': strToU8('{}'), 'app/index.html': strToU8(text) }, { level: 6 });

describe('readZip', () => {
  it('returns every entry with its bytes, in order', () => {
    const entries = readZip(
      zipSync({
        'manifest.json': strToU8('{"a":1}'),
        'app/stored.bin': [new Uint8Array([1, 2, 3]), { level: 0 }],
        'app/index.html': strToU8(text),
        'app/empty.txt': new Uint8Array(0),
      } satisfies Zippable),
    );
    expect(entries.map((e) => e.name)).toEqual([
      'manifest.json',
      'app/stored.bin',
      'app/index.html',
      'app/empty.txt',
    ]);
    expect(entries[1]!.data).toEqual(new Uint8Array([1, 2, 3]));
    expect(new TextDecoder().decode(entries[2]!.data)).toBe(text);
    expect(entries[3]!.data.byteLength).toBe(0);
  });

  it('has the agreed default limits', () => {
    expect(ZIP_LIMITS).toEqual({
      maxEntries: 20_000,
      maxEntryBytes: 100 * MB,
      maxTotalBytes: 200 * MB,
    });
  });

  it('rejects more than 20,000 entries before decompressing', () => {
    const entries: Zippable = {};
    for (let i = 0; i <= 20_000; i++) entries[`app/${i}`] = new Uint8Array(0);
    const data = zipSync(entries);
    expect(codeOf(() => readZipDirectory(data))).toBe('integrity');
    expect(messageOf(() => readZip(data))).toMatch(/20001 entries; the limit is 20000/);
    // Zipping 20,001 entries takes ~2.5 s alone and passed the 5 s default under the full parallel run.
  }, 20_000);

  it('rejects an entry declared over 100 MB before decompressing', () => {
    const data = withDeclaredSize(small(), 'app/index.html', 100 * MB + 1);
    expect(codeOf(() => readZipDirectory(data))).toBe('integrity');
    expect(messageOf(() => readZipDirectory(data))).toMatch(
      /app\/index\.html unpacks to 100\.0 MB/,
    );
  });

  it('rejects entries declared over 200 MB in total before decompressing', () => {
    let data: Uint8Array = zipSync({ a: strToU8('a'), b: strToU8('b'), c: strToU8('c') });
    for (const name of ['a', 'b', 'c']) data = withDeclaredSize(data, name, 70 * MB);
    expect(codeOf(() => readZipDirectory(data))).toBe('integrity');
    expect(messageOf(() => readZipDirectory(data))).toMatch(/more than 200\.0 MB/);
  });

  it('rejects a ZIP64 size marker', () => {
    expect(codeOf(() => readZip(withDeclaredSize(small(), 'app/index.html', 0xffffffff)))).toBe(
      'integrity',
    );
  });

  it('rejects a header that declares fewer bytes than the entry unpacks to', () => {
    const data = withDeclaredSize(small(), 'app/index.html', 100);
    expect(codeOf(() => readZipDirectory(data))).toBeUndefined(); // the lie passes the declared check
    expect(codeOf(() => readZip(data))).toBe('integrity');
    expect(messageOf(() => readZip(data))).toMatch(
      /doesn't unpack to the size its header declares/,
    );
  });

  it('rejects a header that declares more bytes than the entry unpacks to', () => {
    const data = withDeclaredSize(small(), 'app/index.html', text.length + 1);
    expect(codeOf(() => readZip(data))).toBe('integrity');
  });

  it('rejects a stored entry whose size lies', () => {
    const data = zipSync({ 'a.bin': [new Uint8Array(10), { level: 0 }] });
    expect(codeOf(() => readZip(withDeclaredSize(data, 'a.bin', 9)))).toBe('integrity');
  });

  it('counts actual bytes against the limits while decompressing', () => {
    const limits = { maxEntries: 10, maxEntryBytes: 1000, maxTotalBytes: 1500 };
    const data = zipSync({ a: new Uint8Array(900), b: new Uint8Array(900) });
    expect(codeOf(() => readZip(data, limits))).toBe('integrity');
    expect(readZip(data, { ...limits, maxTotalBytes: 1800 })).toHaveLength(2);
  });

  it('rejects a damaged DEFLATE stream as integrity', () => {
    const data = small();
    const view = new DataView(data.buffer);
    const local = view.getUint32(centralHeader(data, 'app/index.html') + 42, true);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    data.fill(0xff, start, start + 8);
    expect(codeOf(() => readZip(data))).toBe('integrity');
  });

  it('rejects data that is not a zip, or an encrypted entry, as unsupported-format', () => {
    expect(codeOf(() => readZip(strToU8('not a zip at all, sorry')))).toBe('unsupported-format');
    expect(codeOf(() => readZip(new Uint8Array(0)))).toBe('unsupported-format');

    const data = small();
    new DataView(data.buffer).setUint16(centralHeader(data, 'app/index.html') + 8, 1, true);
    expect(codeOf(() => readZip(data))).toBe('unsupported-format');
  });
});

describe('unpack uses the checked reader', () => {
  it('rejects a .tapframe with a lying size header', () => {
    const { data } = pack({ manifest: manifest(), files: files({ 'app/index.html': text }) });
    expect(codeOf(() => unpack(withDeclaredSize(data, 'app/index.html', 10)))).toBe('integrity');
  });
});

describe('zip module is safe for the browser runtime', () => {
  it('imports only fflate, errors and paths, which import nothing from Node', () => {
    const imports = (file: string) =>
      [
        ...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(
          /^(?:import|export) [^;]* from '([^']+)'/gm,
        ),
      ].map((m) => m[1]);
    expect([...new Set(imports('./zip.ts'))].sort()).toEqual([
      './errors.js',
      './paths.js',
      'fflate',
    ]);
    expect(imports('./errors.ts')).toEqual([]);
    expect(imports('./paths.ts')).toEqual(['./errors.js']);
  });
});
