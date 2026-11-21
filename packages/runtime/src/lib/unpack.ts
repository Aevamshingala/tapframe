// Session flow step 5: unzip with the zip-bomb limits, validate the manifest, check every sha256.
// Same rules as `@tapframe/core` unpack, with `crypto.subtle` instead of node:crypto.
import {
  assertSafePath,
  CoreError,
  firstEntryName,
  integrityError,
  MAX_FILE_BYTES,
  readZip,
  unsupportedFormat,
} from '@tapframe/core/zip';
import type { Manifest } from '@tapframe/schema';
import { HashesMini, ManifestMini } from '@tapframe/schema/mini';
import { sha256Hex } from './har.js';

export type UnpackedSession = {
  manifest: Manifest;
  /** Every file except `manifest.json` and `hashes.json`. */
  files: Map<string, Uint8Array>;
};

/** Runtime error codes reported to the player (spec › Player › Error codes). */
export type RuntimeErrorCode = 'integrity' | 'unsupported-format' | 'too-large' | 'sw-unavailable';

export async function unpackSession(data: Uint8Array): Promise<UnpackedSession> {
  if (data.byteLength > MAX_FILE_BYTES) {
    throw new CoreError('too-large', 'This demo is larger than 50 MB.');
  }
  if (firstEntryName(data) !== 'manifest.json') {
    throw unsupportedFormat("manifest.json isn't the first entry.");
  }

  const files = new Map<string, Uint8Array>();
  let manifestBytes: Uint8Array | undefined;
  let hashesBytes: Uint8Array | undefined;
  const seen = new Set<string>();
  for (const { name, data: bytes } of readZip(data)) {
    if (name.endsWith('/')) continue;
    assertSafePath(name);
    if (seen.has(name)) throw unsupportedFormat(`${name} appears twice.`);
    seen.add(name);
    if (name === 'manifest.json') manifestBytes = bytes;
    else if (name === 'hashes.json') hashesBytes = bytes;
    else files.set(name, bytes);
  }
  if (!manifestBytes) throw unsupportedFormat('manifest.json is missing.');
  if (!hashesBytes) throw unsupportedFormat('hashes.json is missing.');
  if (!files.has('app/index.html')) throw unsupportedFormat('app/index.html is missing.');

  const manifest = ManifestMini.safeParse(parseJson(manifestBytes, 'manifest.json'));
  if (!manifest.success) throw unsupportedFormat("manifest.json doesn't match format 1.");
  const hashes = HashesMini.safeParse(parseJson(hashesBytes, 'hashes.json'));
  if (!hashes.success) throw unsupportedFormat('hashes.json must map each path to a sha256.');

  const all = new Map(files).set('manifest.json', manifestBytes);
  for (const [path, bytes] of all) {
    const expected = hashes.data[path];
    if (expected === undefined) throw integrityError(`${path} has no hash.`);
    if (expected !== (await sha256Hex(bytes)))
      throw integrityError(`${path} doesn't match its hash.`);
  }
  for (const path of Object.keys(hashes.data)) {
    if (!all.has(path)) throw integrityError(`hashes.json lists ${path}, which isn't in the file.`);
  }
  return { manifest: manifest.data, files };
}

/** Maps any unpack failure to a runtime error code and a short message for the player. */
export function toRuntimeError(error: unknown): { code: RuntimeErrorCode; message: string } {
  if (error instanceof CoreError) {
    if (error.code === 'integrity' || error.code === 'too-large') {
      return { code: error.code, message: error.message };
    }
    return { code: 'unsupported-format', message: error.message };
  }
  return { code: 'unsupported-format', message: "This demo file couldn't be read." };
}

function parseJson(bytes: Uint8Array, path: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw unsupportedFormat(`${path} isn't valid JSON.`);
  }
}
