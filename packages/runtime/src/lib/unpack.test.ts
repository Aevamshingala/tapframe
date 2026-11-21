import { pack, unpack as coreUnpack, type PackInput } from '@tapframe/core';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { toRuntimeError, unpackSession } from './unpack.js';

const manifest: PackInput['manifest'] = {
  format: 1,
  id: 'com.example.demo',
  name: 'Demo',
  version: '1.0.0',
  buildId: '01JD8Z5K4Q2W3E4R5T6Y7U8I9O',
  createdAt: '2026-11-20T10:00:00.000Z',
  cliVersion: '0.0.0',
  framework: 'expo',
  runtime: 'web',
  entry: 'app/index.html',
  basePath: '/app/',
  device: { preset: 'pixel-8' },
  platformLook: 'android',
  statusBar: { style: 'dark-content', background: '#ffffff' },
  shims: {},
};
const files = () =>
  new Map<string, Uint8Array>([
    ['app/index.html', strToU8('<!doctype html><title>x</title>')],
    ['app/a.js', strToU8('console.log(1)')],
    ['seed/files/p.jpg', new Uint8Array([1, 2, 3])],
  ]);
const packed = () => pack({ manifest, files: files() }).data;

async function codeOf(data: Uint8Array): Promise<string | undefined> {
  try {
    await unpackSession(data);
  } catch (error) {
    return toRuntimeError(error).code;
  }
  return undefined;
}

function tamper(data: Uint8Array, path: string, bytes: Uint8Array): Uint8Array {
  const entries: Record<string, Uint8Array> = unzipSync(data);
  entries[path] = bytes;
  return zipSync({ 'manifest.json': entries['manifest.json']!, ...entries });
}

describe('unpackSession', () => {
  it('returns the same manifest and files as the CLI unpack', async () => {
    const data = packed();
    const browser = await unpackSession(data);
    const node = coreUnpack(data);
    expect(browser.manifest).toEqual(node.manifest);
    expect(browser.files).toEqual(node.files);
    expect(browser.manifest.seed.networkPolicy).toBe('replay-only');
  });

  it('reports a changed file as integrity', async () => {
    expect(await codeOf(tamper(packed(), 'app/a.js', strToU8('evil()')))).toBe('integrity');
  });

  it('reports an extra file as integrity', async () => {
    expect(await codeOf(tamper(packed(), 'app/extra.js', strToU8('x')))).toBe('integrity');
  });

  it('reports a lying size header as integrity (zip-bomb guard)', async () => {
    const data = packed().slice();
    const view = new DataView(data.buffer);
    for (let at = 0; at + 46 < data.length; at++) {
      if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, 1, true);
    }
    expect(await codeOf(data)).toBe('integrity');
  });

  it('reports format 2 and a non-zip as unsupported-format', async () => {
    const bad = zipSync({
      'manifest.json': strToU8(JSON.stringify({ ...manifest, format: 2 })),
      'app/index.html': strToU8('x'),
      'hashes.json': strToU8('{}'),
    });
    expect(await codeOf(bad)).toBe('unsupported-format');
    expect(await codeOf(strToU8('definitely not a zip file at all'))).toBe('unsupported-format');
  });

  it('reports a path with ".." as unsupported-format', async () => {
    expect(await codeOf(tamper(packed(), '../x.js', strToU8('x')))).toBe('unsupported-format');
  });

  it('reports more than 50 MB as too-large', async () => {
    expect(await codeOf(new Uint8Array(50 * 1024 * 1024 + 1))).toBe('too-large');
  });

  it('maps unknown errors to unsupported-format', () => {
    expect(toRuntimeError(new Error('boom')).code).toBe('unsupported-format');
  });
});
