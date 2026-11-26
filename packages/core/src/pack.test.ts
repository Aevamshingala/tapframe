import { randomBytes } from 'node:crypto';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CoreError } from './errors.js';
import { readDirFiles } from './files.js';
import { pack, sha256Hex, unpack } from './pack.js';
import { MAX_FILE_BYTES, WARN_FILE_BYTES } from './zip.js';
import { files, manifest, tempDir } from './test-helpers.js';

const sample = () =>
  files({
    'app/index.html': '<!doctype html><html><head></head><body></body></html>',
    'app/_expo/static/js/web/entry-abc.js': 'console.log("hi")',
    'app/assets/logo.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255]),
    'seed/storage.json': '{"localStorage":{"k":"v"}}',
    'poster.webp': new Uint8Array([1, 2, 3]),
  });

function entryNames(data: Uint8Array): string[] {
  const names: string[] = [];
  unzipSync(data, {
    filter: (f) => {
      names.push(f.name);
      return false;
    },
  });
  return names;
}

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof CoreError ? error.code : `not CoreError: ${String(error)}`;
  }
  return undefined;
}

/** Rewrites one entry of a packed file without updating hashes.json. */
function tamper(data: Uint8Array, path: string, bytes: Uint8Array): Uint8Array {
  const entries: Record<string, Uint8Array> = unzipSync(data);
  entries[path] = bytes;
  const ordered = { 'manifest.json': entries['manifest.json']!, ...entries };
  return zipSync(ordered);
}

describe('pack / unpack', () => {
  it('round trip is byte-identical', () => {
    const input = sample();
    const { data } = pack({ manifest: manifest(), files: input });
    const out = unpack(data);
    expect(out.files).toEqual(input);
    expect(out.manifest.id).toBe('com.example.demo');
  });

  it('is deterministic: the same input gives the same bytes', () => {
    const a = pack({ manifest: manifest(), files: sample() }).data;
    const b = pack({ manifest: manifest(), files: sample() }).data;
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it('writes manifest.json as entry 0, files sorted, hashes.json last', () => {
    const { data } = pack({ manifest: manifest(), files: sample() });
    expect(entryNames(data)).toEqual([
      'manifest.json',
      'app/_expo/static/js/web/entry-abc.js',
      'app/assets/logo.png',
      'app/index.html',
      'poster.webp',
      'seed/storage.json',
      'hashes.json',
    ]);
  });

  it('applies manifest defaults before writing', () => {
    const { data, manifest: m } = pack({ manifest: manifest(), files: sample() });
    const written = JSON.parse(strFromU8(unzipSync(data)['manifest.json']!));
    expect(written.seed.ignoreParams).toEqual(['_', 't', 'timestamp', 'cacheBust']);
    expect(written).toEqual(m);
  });

  it('hashes every entry except hashes.json, including manifest.json', () => {
    const input = sample();
    const { data, hashes } = pack({ manifest: manifest(), files: input });
    const entries = unzipSync(data);
    expect(Object.keys(hashes).sort()).toEqual([...input.keys(), 'manifest.json'].sort());
    for (const [path, hash] of Object.entries(hashes)) expect(hash).toBe(sha256Hex(entries[path]!));
    expect(JSON.parse(strFromU8(entries['hashes.json']!))).toEqual(hashes);
  });

  it('rejects an invalid manifest with the field paths', () => {
    try {
      pack({ manifest: manifest({ name: '' }), files: sample() });
      expect.unreachable();
    } catch (error) {
      expect((error as CoreError).code).toBe('invalid-manifest');
      expect((error as CoreError).details[0]).toMatch(/^name:/);
    }
  });

  it('requires app/index.html', () => {
    expect(codeOf(() => pack({ manifest: manifest(), files: files({ 'app/a.js': 'x' }) }))).toBe(
      'missing-file',
    );
  });

  it.each(['manifest.json', 'hashes.json'])('refuses %s as an input file', (path) => {
    const input = sample().set(path, strToU8('{}'));
    expect(codeOf(() => pack({ manifest: manifest(), files: input }))).toBe('unsafe-path');
  });

  it.each(['../evil.js', 'app/../../evil.js', '/etc/passwd', 'C:/x.js', 'app\\x.js', 'app//x.js'])(
    'rejects the unsafe path %s',
    (path) => {
      const input = sample().set(path, strToU8('x'));
      expect(codeOf(() => pack({ manifest: manifest(), files: input }))).toBe('unsafe-path');
    },
  );

  it('rejects a file over 50 MB and warns over 10 MB', () => {
    // Random bytes don't compress, so the zip is about as large as the input.
    const big = (bytes: number) => sample().set('app/big.bin', new Uint8Array(randomBytes(bytes)));

    const warned = pack({ manifest: manifest(), files: big(WARN_FILE_BYTES + 1024) });
    expect(warned.warnings).toHaveLength(1);
    expect(warned.warnings[0]).toMatch(/MB/);
    expect(pack({ manifest: manifest(), files: sample() }).warnings).toEqual([]);

    expect(codeOf(() => pack({ manifest: manifest(), files: big(MAX_FILE_BYTES) }))).toBe(
      'too-large',
    );
    // Compresses ~60 MB (the limit is on the compressed file, so it can't be smaller): ~20 s alone,
    // 34 s when build, typecheck, lint and every package's tests run in parallel on 4 cores.
  }, 120_000);
});

describe('unpack checks', () => {
  const packed = () => pack({ manifest: manifest(), files: sample() }).data;

  it('rejects a changed file (integrity)', () => {
    const bad = tamper(packed(), 'app/index.html', strToU8('<html>changed</html>'));
    expect(codeOf(() => unpack(bad))).toBe('integrity');
  });

  it('rejects a changed manifest (integrity)', () => {
    const entries = unzipSync(packed());
    const m = JSON.parse(strFromU8(entries['manifest.json']!));
    const bad = tamper(packed(), 'manifest.json', strToU8(JSON.stringify({ ...m, name: 'Other' })));
    expect(codeOf(() => unpack(bad))).toBe('integrity');
  });

  it('rejects an extra file without a hash, and a hash without a file', () => {
    expect(codeOf(() => unpack(tamper(packed(), 'app/extra.js', strToU8('x'))))).toBe('integrity');

    const entries = unzipSync(packed());
    const hashes = JSON.parse(strFromU8(entries['hashes.json']!));
    hashes['app/gone.js'] = '0'.repeat(64);
    expect(
      codeOf(() => unpack(tamper(packed(), 'hashes.json', strToU8(JSON.stringify(hashes))))),
    ).toBe('integrity');
  });

  it('rejects a hashes.json that is not path → sha256', () => {
    for (const bad of ['[]', '{"app/index.html":"XYZ"}', 'not json']) {
      expect(codeOf(() => unpack(tamper(packed(), 'hashes.json', strToU8(bad))))).toBe(
        'unsupported-format',
      );
    }
  });

  it('rejects a zip whose first entry is not manifest.json', () => {
    const entries = unzipSync(packed());
    const { 'manifest.json': m, ...rest } = entries;
    expect(codeOf(() => unpack(zipSync({ ...rest, 'manifest.json': m! })))).toBe(
      'unsupported-format',
    );
  });

  it('rejects data that is not a zip', () => {
    expect(codeOf(() => unpack(strToU8('hello world, definitely not a zip file')))).toBe(
      'unsupported-format',
    );
  });

  it('rejects a manifest of another format', () => {
    const bad = zipSync({
      'manifest.json': strToU8(JSON.stringify({ ...manifest(), format: 2 })),
      'app/index.html': strToU8('<html></html>'),
      'hashes.json': strToU8('{}'),
    });
    expect(codeOf(() => unpack(bad))).toBe('unsupported-format');
  });

  it('rejects a missing app/index.html or hashes.json', () => {
    const m = strToU8(JSON.stringify(manifest()));
    expect(
      codeOf(() => unpack(zipSync({ 'manifest.json': m, 'hashes.json': strToU8('{}') }))),
    ).toBe('unsupported-format');
    expect(
      codeOf(() => unpack(zipSync({ 'manifest.json': m, 'app/index.html': strToU8('x') }))),
    ).toBe('unsupported-format');
  });

  it('rejects a zip with the same path twice', () => {
    // fflate keys are unique, so zip "app/a.js" + "app/b.js" and rename "b" to "a" in both headers.
    const entries = unzipSync(packed());
    const bytes = zipSync({
      'manifest.json': entries['manifest.json']!,
      'app/index.html': entries['app/index.html']!,
      'app/a.js': strToU8('x'),
      'app/b.js': strToU8('y'),
    });
    const view = new DataView(bytes.buffer);
    let renamed = 0;
    for (let at = 0; at + 46 < bytes.length; at++) {
      const sig = view.getUint32(at, true);
      const nameAt = sig === 0x04034b50 ? at + 30 : sig === 0x02014b50 ? at + 46 : -1;
      if (
        nameAt > 0 &&
        new TextDecoder().decode(bytes.subarray(nameAt, nameAt + 8)) === 'app/b.js'
      ) {
        bytes[nameAt + 4] = 0x61; // 'b' → 'a'
        renamed++;
      }
    }
    expect(renamed).toBe(2);
    try {
      unpack(bytes);
      expect.unreachable();
    } catch (error) {
      expect((error as CoreError).code).toBe('unsupported-format');
      expect((error as CoreError).message).toMatch(/app\/a\.js appears twice/);
    }
  });

  it('rejects an entry with ".." in its path', () => {
    const bad = tamper(packed(), '../evil.js', strToU8('x'));
    expect(codeOf(() => unpack(bad))).toBe('unsafe-path');
  });

  it('rejects input over 50 MB before unzipping', () => {
    expect(codeOf(() => unpack(new Uint8Array(MAX_FILE_BYTES + 1)))).toBe('too-large');
  });
});

describe('readDirFiles', () => {
  it('reads a folder into sorted POSIX paths with a prefix', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'b', 'c'), { recursive: true });
    await writeFile(join(dir, 'index.html'), '<html></html>');
    await writeFile(join(dir, 'b', 'c', 'x.js'), 'x');
    await writeFile(join(dir, 'a.css'), 'a');
    const out = await readDirFiles(dir, 'app/');
    expect([...out.keys()]).toEqual(['app/a.css', 'app/b/c/x.js', 'app/index.html']);
    expect(strFromU8(out.get('app/b/c/x.js')!)).toBe('x');
  });

  it('rejects a symlink (a junction on Windows)', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'real'));
    await writeFile(join(dir, 'real', 'f.txt'), 'f');
    await symlink(
      join(dir, 'real'),
      join(dir, 'link'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(readDirFiles(dir, 'app/')).rejects.toMatchObject({ code: 'symlink' });
  });
});
