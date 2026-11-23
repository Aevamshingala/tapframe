import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { MAX_MANIFEST_BYTES, readManifest, webcamEnabled } from './manifest.js';

const buf = (u: Uint8Array) =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
const zip = (files: Zippable, level: 0 | 6 = 6) => buf(zipSync(files, { level }));
const camera = (options?: Record<string, unknown>) => ({
  name: 'Demo',
  shims: { 'expo-image-picker': { shim: 'camera', ...(options ? { options } : {}) } },
});

describe('readManifest (M1.5-b: allow="camera" is decided before the iframe exists)', () => {
  it('reads a deflated manifest.json (as core packs it) and a stored one', async () => {
    const m = camera({ webcam: true });
    const files = { 'manifest.json': strToU8(JSON.stringify(m)), 'app/index.html': strToU8('x') };
    expect(await readManifest(zip(files))).toEqual(m);
    expect(await readManifest(zip(files, 0))).toEqual(m);
  });

  it('finds manifest.json when it is not the first entry', async () => {
    const files = { 'app/index.html': strToU8('x'), 'manifest.json': strToU8('{"name":"B"}') };
    expect(await readManifest(zip(files))).toEqual({ name: 'B' });
  });

  it('null for anything unexpected: not a zip, no manifest, bad JSON, not an object', async () => {
    expect(await readManifest(new Uint8Array([1, 2, 3]).buffer)).toBeNull();
    expect(await readManifest(new ArrayBuffer(0))).toBeNull();
    expect(await readManifest(zip({ 'app/manifest.json': strToU8('{}') }))).toBeNull();
    expect(await readManifest(zip({ 'manifest.json': strToU8('{oops') }))).toBeNull();
    expect(await readManifest(zip({ 'manifest.json': strToU8('[1]') }))).toBeNull();
    expect(await readManifest(zip({ 'manifest.json': new Uint8Array([0xff, 0xfe]) }))).toBeNull();
  });

  it('null for a truncated file', async () => {
    const z = zip({ 'manifest.json': strToU8('{"name":"A"}') });
    expect(await readManifest(z.slice(0, z.byteLength - 30))).toBeNull();
    expect(await readManifest(z.slice(20))).toBeNull();
  });

  it('refuses a manifest that inflates past the limit (zip bomb), without inflating it all', async () => {
    const big = strToU8(JSON.stringify({ pad: ' '.repeat(MAX_MANIFEST_BYTES + 10) }));
    expect(await readManifest(zip({ 'manifest.json': big }))).toBeNull(); // deflated: stopped while inflating
    expect(await readManifest(zip({ 'manifest.json': big }, 0))).toBeNull(); // stored: by its size
  });

  it('no DecompressionStream → null (the safe default: no camera)', async () => {
    const z = zip({ 'manifest.json': strToU8(JSON.stringify(camera({ webcam: true }))) });
    expect(await readManifest(z, async () => null)).toBeNull();
  });
});

describe('webcamEnabled', () => {
  it('only the camera shim with options.webcam === true', () => {
    expect(webcamEnabled(camera({ webcam: true }))).toBe(true);
    expect(webcamEnabled(camera())).toBe(false);
    expect(webcamEnabled(camera({ webcam: 'true' }))).toBe(false);
    expect(webcamEnabled(camera({ webcam: false }))).toBe(false);
    expect(
      webcamEnabled({ shims: { 'expo-haptics': { shim: 'haptics', options: { webcam: true } } } }),
    ).toBe(false);
    expect(webcamEnabled({ shims: [] })).toBe(false);
    expect(webcamEnabled({})).toBe(false);
    expect(webcamEnabled(null)).toBe(false);
  });
});
