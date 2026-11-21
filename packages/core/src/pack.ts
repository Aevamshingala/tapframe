import { createHash } from 'node:crypto';
import { Hashes, Manifest, type ManifestInput } from '@tapframe/schema';
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import { CoreError, integrityError, unsupportedFormat } from './errors.js';
import { firstEntryName, MAX_FILE_BYTES, readZip, WARN_FILE_BYTES } from './zip.js';
import { assertSafePath } from './paths.js';
import {
  emptyReport,
  mergeReports,
  sanitizeHar,
  scanStorageSeed,
  secretWarnings,
  type SecretReport,
} from './secrets.js';

export const MANIFEST_PATH = 'manifest.json';
export const HASHES_PATH = 'hashes.json';
export const ENTRY_PATH = 'app/index.html';

export type PackInput = {
  manifest: ManifestInput;
  /** Every file except `manifest.json` and `hashes.json`, keyed by zip path. Must include `app/index.html`. */
  files: Map<string, Uint8Array>;
};

export type PackResult = {
  data: Uint8Array;
  manifest: Manifest;
  hashes: Hashes;
  /** Includes the SEC-R3 lines from `secrets` (locations and kinds only, never values). */
  warnings: string[];
  /** What was removed from the recorded network and which potential secrets were found (SEC-R3). */
  secrets: SecretReport;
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

  const { files, secrets } = cleanSeeds(manifest, input.files);

  const manifestBytes = strToU8(JSON.stringify(manifest, null, 2));
  const paths = [...files.keys()].sort();
  const hashes: Hashes = { [MANIFEST_PATH]: sha256Hex(manifestBytes) };
  for (const path of paths) hashes[path] = sha256Hex(files.get(path)!);

  // Insertion order is zip entry order.
  const entries: Zippable = { [MANIFEST_PATH]: manifestBytes };
  for (const path of paths) entries[path] = files.get(path)!;
  entries[HASHES_PATH] = strToU8(JSON.stringify(hashes, null, 2));

  const data = zipSync(entries, { level: 6, mtime: new Date(manifest.createdAt) });

  if (data.byteLength > MAX_FILE_BYTES) {
    throw new CoreError(
      'too-large',
      `The .tapframe file would be ${formatMB(data.byteLength)}; the limit is ${formatMB(MAX_FILE_BYTES)}.`,
      'Remove large assets or seed files (check app fonts, images and seed/files), then build again.',
    );
  }
  const warnings = secretWarnings(secrets);
  if (data.byteLength > WARN_FILE_BYTES) {
    warnings.push(
      `The .tapframe file is ${formatMB(data.byteLength)}. Files over ${formatMB(WARN_FILE_BYTES)} load slowly; consider removing large assets.`,
    );
  }
  return { data, manifest, hashes, warnings, secrets };
}

/**
 * SEC-R3, before anything is hashed or zipped: the HAR at `seed.network` loses its sensitive
 * headers and cookies, and it and `seed.storage` are scanned for secrets. A HAR that isn't JSON
 * can't be cleaned, so it is refused rather than packed as is.
 */
function cleanSeeds(
  manifest: Manifest,
  input: ReadonlyMap<string, Uint8Array>,
): { files: Map<string, Uint8Array>; secrets: SecretReport } {
  const files = new Map(input);
  let secrets = emptyReport();
  const harPath = manifest.seed.network;
  const harBytes = harPath ? files.get(harPath) : undefined;
  if (harPath && harBytes) {
    let har: unknown;
    try {
      har = JSON.parse(strFromU8(harBytes));
    } catch {
      throw new CoreError(
        'invalid-seed',
        `The recorded network ${harPath} isn't valid JSON, so it can't be checked for secrets.`,
        'Export the HAR again from the browser (or with tapframe record), then build again.',
      );
    }
    const clean = sanitizeHar(har, harPath);
    secrets = clean.report;
    if (Object.keys(clean.report.removedHeaders).length || clean.report.removedCookies) {
      files.set(harPath, strToU8(JSON.stringify(clean.har)));
    }
  }
  const storagePath = manifest.seed.storage;
  const storageBytes = storagePath ? files.get(storagePath) : undefined;
  if (storagePath && storageBytes) {
    let value: unknown;
    try {
      value = JSON.parse(strFromU8(storageBytes));
    } catch {
      // The runtime ignores an unreadable storage seed; still scan it as text.
      value = { file: { text: strFromU8(storageBytes) } };
    }
    secrets = mergeReports(secrets, scanStorageSeed(value, storagePath));
  }
  return { files, secrets };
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
    throw unsupportedFormat(`${MANIFEST_PATH} isn't the first entry.`);
  }

  // Limits are checked on declared sizes before decompressing, then on actual bytes.
  const entries = readZip(data);

  const files = new Map<string, Uint8Array>();
  let manifestBytes: Uint8Array | undefined;
  let hashesBytes: Uint8Array | undefined;
  const seen = new Set<string>();
  for (const { name: path, data: bytes } of entries) {
    if (path.endsWith('/')) continue; // directory entry
    assertSafePath(path);
    if (seen.has(path)) throw unsupportedFormat(`${path} appears twice.`);
    seen.add(path);
    if (path === MANIFEST_PATH) manifestBytes = bytes;
    else if (path === HASHES_PATH) hashesBytes = bytes;
    else files.set(path, bytes);
  }
  if (!manifestBytes) throw unsupportedFormat(`${MANIFEST_PATH} is missing.`);
  if (!hashesBytes) throw unsupportedFormat(`${HASHES_PATH} is missing.`);
  if (!files.has(ENTRY_PATH)) throw unsupportedFormat(`${ENTRY_PATH} is missing.`);

  const parsed = Manifest.safeParse(parseJson(manifestBytes, MANIFEST_PATH));
  if (!parsed.success) {
    throw unsupportedFormat(
      `${MANIFEST_PATH} doesn't match format 1 (${parsed.error.issues.map((i) => i.path.join('.') || '(root)').join(', ')}).`,
    );
  }
  const hashes = parseHashes(parseJson(hashesBytes, HASHES_PATH));

  const all = new Map(files).set(MANIFEST_PATH, manifestBytes);
  for (const [path, bytes] of all) {
    const expected = hashes[path];
    if (expected === undefined) throw integrityError(`${path} has no hash in ${HASHES_PATH}.`);
    if (expected !== sha256Hex(bytes)) throw integrityError(`${path} doesn't match its hash.`);
  }
  for (const path of Object.keys(hashes)) {
    if (!all.has(path))
      throw integrityError(`${HASHES_PATH} lists ${path}, which isn't in the file.`);
  }

  return { manifest: parsed.data, files, hashes };
}

function parseJson(bytes: Uint8Array, path: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw unsupportedFormat(`${path} isn't valid JSON.`);
  }
}

function parseHashes(value: unknown): Hashes {
  const parsed = Hashes.safeParse(value);
  if (!parsed.success) throw unsupportedFormat(`${HASHES_PATH} must map each path to a sha256.`);
  return parsed.data;
}

function formatMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
