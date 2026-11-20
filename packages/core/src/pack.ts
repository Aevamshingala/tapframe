import { createHash } from 'node:crypto';
import { Hashes, Manifest, type ManifestInput } from '@tapframe/schema';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { CoreError } from './errors.js';
import { assertSafePath } from './paths.js';

export const MANIFEST_PATH = 'manifest.json';
export const HASHES_PATH = 'hashes.json';
export const ENTRY_PATH = 'app/index.html';

/** Hard limit for a .tapframe file. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Above this size the CLI warns. */
export const WARN_FILE_BYTES = 10 * 1024 * 1024;

export type PackInput = {
  manifest: ManifestInput;
  /** Every file except `manifest.json` and `hashes.json`, keyed by zip path. Must include `app/index.html`. */
  files: Map<string, Uint8Array>;
};

export type PackResult = {
  data: Uint8Array;
  manifest: Manifest;
  hashes: Hashes;
  warnings: string[];
};

export type UnpackResult = {
  manifest: Manifest;
  /** Every file except `manifest.json` and `hashes.json`. */
  files: Map<string, Uint8Array>;
  hashes: Hashes;
};

export function sha256Hex(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Builds a .tapframe zip: `manifest.json` first, then the files sorted by path, then `hashes.json`.
 * Entry times come from `manifest.createdAt`, so the same input always gives the same bytes.
 */
export function pack(input: PackInput): PackResult {
  const parsed = Manifest.safeParse(input.manifest);
  if (!parsed.success) {
    throw new CoreError(
      'invalid-manifest',
      'The manifest is invalid.',
      undefined,
      parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  const manifest = parsed.data;

  for (const path of input.files.keys()) {
    assertSafePath(path);
    if (path === MANIFEST_PATH || path === HASHES_PATH) {
      throw new CoreError(
        'unsafe-path',
        `"${path}" is written by Tapframe and can't be packed as a file.`,
      );
    }
  }
  if (!input.files.has(ENTRY_PATH)) {
    throw new CoreError(
      'missing-file',
      `The build has no ${ENTRY_PATH}.`,
      'Check that the framework build produced index.html in its output folder.',
    );
  }

  const manifestBytes = strToU8(JSON.stringify(manifest, null, 2));
  const paths = [...input.files.keys()].sort();
  const hashes: Hashes = { [MANIFEST_PATH]: sha256Hex(manifestBytes) };
  for (const path of paths) hashes[path] = sha256Hex(input.files.get(path)!);

  // Insertion order is zip entry order.
  const entries: Zippable = { [MANIFEST_PATH]: manifestBytes };
  for (const path of paths) entries[path] = input.files.get(path)!;
  entries[HASHES_PATH] = strToU8(JSON.stringify(hashes, null, 2));

  const data = zipSync(entries, { level: 6, mtime: new Date(manifest.createdAt) });

  if (data.byteLength > MAX_FILE_BYTES) {
    throw new CoreError(
      'too-large',
      `The .tapframe file would be ${formatMB(data.byteLength)}; the limit is ${formatMB(MAX_FILE_BYTES)}.`,
      'Remove large assets or seed files (check app fonts, images and seed/files), then build again.',
    );
  }
  const warnings: string[] = [];
  if (data.byteLength > WARN_FILE_BYTES) {
    warnings.push(
      `The .tapframe file is ${formatMB(data.byteLength)}. Files over ${formatMB(WARN_FILE_BYTES)} load slowly; consider removing large assets.`,
    );
  }
  return { data, manifest, hashes, warnings };
}

/** Reads and verifies a .tapframe zip. Throws `unsupported-format` for a malformed file and `integrity` for a hash mismatch. */
export function unpack(data: Uint8Array): UnpackResult {
  if (data.byteLength > MAX_FILE_BYTES) {
    throw new CoreError(
      'too-large',
      `The file is ${formatMB(data.byteLength)}; the limit is ${formatMB(MAX_FILE_BYTES)}.`,
    );
  }
  if (firstEntryName(data) !== MANIFEST_PATH) {
    throw unsupported(`${MANIFEST_PATH} isn't the first entry.`);
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(data);
  } catch (error) {
    throw unsupported(`it isn't a valid zip (${(error as Error).message}).`);
  }

  const files = new Map<string, Uint8Array>();
  let manifestBytes: Uint8Array | undefined;
  let hashesBytes: Uint8Array | undefined;
  for (const [path, bytes] of Object.entries(entries)) {
    if (path.endsWith('/')) continue; // directory entry
    assertSafePath(path);
    if (path === MANIFEST_PATH) manifestBytes = bytes;
    else if (path === HASHES_PATH) hashesBytes = bytes;
    else files.set(path, bytes);
  }
  if (!manifestBytes) throw unsupported(`${MANIFEST_PATH} is missing.`);
  if (!hashesBytes) throw unsupported(`${HASHES_PATH} is missing.`);
  if (!files.has(ENTRY_PATH)) throw unsupported(`${ENTRY_PATH} is missing.`);

  const parsed = Manifest.safeParse(parseJson(manifestBytes, MANIFEST_PATH));
  if (!parsed.success) {
    throw unsupported(
      `${MANIFEST_PATH} doesn't match format 1 (${parsed.error.issues.map((i) => i.path.join('.') || '(root)').join(', ')}).`,
    );
  }
  const hashes = parseHashes(parseJson(hashesBytes, HASHES_PATH));

  const all = new Map(files).set(MANIFEST_PATH, manifestBytes);
  for (const [path, bytes] of all) {
    const expected = hashes[path];
    if (expected === undefined) throw integrity(`${path} has no hash in ${HASHES_PATH}.`);
    if (expected !== sha256Hex(bytes)) throw integrity(`${path} doesn't match its hash.`);
  }
  for (const path of Object.keys(hashes)) {
    if (!all.has(path)) throw integrity(`${HASHES_PATH} lists ${path}, which isn't in the file.`);
  }

  return { manifest: parsed.data, files, hashes };
}

/** Name of the first local file header, or undefined if the data doesn't start with one. */
function firstEntryName(data: Uint8Array): string | undefined {
  if (data.byteLength < 30) return undefined;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) return undefined;
  const nameLength = view.getUint16(26, true);
  if (30 + nameLength > data.byteLength) return undefined;
  return strFromU8(data.subarray(30, 30 + nameLength));
}

function parseJson(bytes: Uint8Array, path: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw unsupported(`${path} isn't valid JSON.`);
  }
}

function parseHashes(value: unknown): Hashes {
  const parsed = Hashes.safeParse(value);
  if (!parsed.success) throw unsupported(`${HASHES_PATH} must map each path to a sha256.`);
  return parsed.data;
}

function unsupported(reason: string): CoreError {
  return new CoreError(
    'unsupported-format',
    `This isn't a valid .tapframe file: ${reason}`,
    'Build it again with tapframe build.',
  );
}

function integrity(reason: string): CoreError {
  return new CoreError(
    'integrity',
    `The .tapframe file is damaged or was changed after it was built: ${reason}`,
    'Build it again with tapframe build.',
  );
}

function formatMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
