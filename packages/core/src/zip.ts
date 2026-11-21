// Zip reader with zip-bomb limits. Pure: no Node APIs, so the runtime can bundle it
// (import from '@tapframe/core/zip'). Only stored and DEFLATE entries, no ZIP64.
import { Inflate } from 'fflate';
import { integrityError, unsupportedFormat } from './errors.js';

export { CoreError, integrityError, unsupportedFormat, type CoreErrorCode } from './errors.js';
export { assertSafePath } from './paths.js';

/** Hard limit for a .tapframe file. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Above this size the CLI warns. */
export const WARN_FILE_BYTES = 10 * 1024 * 1024;

export type ZipLimits = {
  maxEntries: number;
  /** Uncompressed bytes per entry. */
  maxEntryBytes: number;
  /** Uncompressed bytes for all entries together. */
  maxTotalBytes: number;
};

export const ZIP_LIMITS: Readonly<ZipLimits> = {
  maxEntries: 20_000,
  maxEntryBytes: 100 * 1024 * 1024,
  maxTotalBytes: 200 * 1024 * 1024,
};

export type ZipEntryInfo = {
  name: string;
  method: number;
  compressedSize: number;
  /** Uncompressed size as declared in the central directory. */
  size: number;
  localHeaderOffset: number;
};

export type ZipEntry = { name: string; data: Uint8Array };

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const STORED = 0;
const DEFLATE = 8;
const CHUNK = 64 * 1024;

const decoder = new TextDecoder();

/**
 * Lists the entries from the central directory and checks the declared sizes against the
 * limits, without decompressing anything. Throws `integrity` on a limit violation and
 * `unsupported-format` on a malformed zip.
 */
export function readZipDirectory(data: Uint8Array, limits: ZipLimits = ZIP_LIMITS): ZipEntryInfo[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const eocd = findEocd(view);
  const count = view.getUint16(eocd + 10, true);
  const dirOffset = view.getUint32(eocd + 16, true);
  if (count > limits.maxEntries) {
    throw integrityError(`it has ${count} entries; the limit is ${limits.maxEntries}.`);
  }

  const entries: ZipEntryInfo[] = [];
  let total = 0;
  let at = dirOffset;
  for (let i = 0; i < count; i++) {
    if (at + 46 > data.byteLength || view.getUint32(at, true) !== CENTRAL_SIG) {
      throw unsupportedFormat('its central directory is damaged.');
    }
    const flags = view.getUint16(at + 8, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    if (at + 46 + nameLength > data.byteLength) {
      throw unsupportedFormat('its central directory is damaged.');
    }
    const entry: ZipEntryInfo = {
      name: decoder.decode(data.subarray(at + 46, at + 46 + nameLength)),
      method: view.getUint16(at + 10, true),
      compressedSize: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      localHeaderOffset: view.getUint32(at + 42, true),
    };
    if (flags & 1) throw unsupportedFormat(`${entry.name} is encrypted.`);
    if (entry.method !== STORED && entry.method !== DEFLATE) {
      throw unsupportedFormat(`${entry.name} uses an unsupported compression method.`);
    }
    // ZIP64 marks sizes as 0xFFFFFFFF, which is over the per-entry limit anyway.
    if (entry.size > limits.maxEntryBytes) {
      throw integrityError(
        `${entry.name} unpacks to ${formatBytes(entry.size)}; the limit per file is ${formatBytes(limits.maxEntryBytes)}.`,
      );
    }
    total += entry.size;
    if (total > limits.maxTotalBytes) {
      throw integrityError(
        `it unpacks to more than ${formatBytes(limits.maxTotalBytes)}, the limit for all files together.`,
      );
    }
    entries.push(entry);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * Unzips every entry, in central-directory order. Checks the limits on the declared sizes
 * first, then counts the actual bytes while decompressing and stops as soon as an entry
 * produces more (or ends with fewer) bytes than it declared.
 */
export function readZip(data: Uint8Array, limits: ZipLimits = ZIP_LIMITS): ZipEntry[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out: ZipEntry[] = [];
  let total = 0;
  for (const entry of readZipDirectory(data, limits)) {
    const at = entry.localHeaderOffset;
    if (at + 30 > data.byteLength || view.getUint32(at, true) !== LOCAL_SIG) {
      throw unsupportedFormat(`the local header of ${entry.name} is damaged.`);
    }
    const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
    const end = start + entry.compressedSize;
    if (end > data.byteLength) throw unsupportedFormat(`${entry.name} is cut off.`);

    const bytes = inflateEntry(entry, data.subarray(start, end));
    total += bytes.byteLength;
    if (bytes.byteLength > limits.maxEntryBytes || total > limits.maxTotalBytes) {
      throw integrityError('it unpacks to more than its size limits.');
    }
    out.push({ name: entry.name, data: bytes });
  }
  return out;
}

function inflateEntry(entry: ZipEntryInfo, compressed: Uint8Array): Uint8Array {
  const lying = () =>
    integrityError(`${entry.name} doesn't unpack to the size its header declares.`);

  if (entry.method === STORED) {
    if (compressed.byteLength !== entry.size) throw lying();
    return compressed.slice();
  }

  const out = new Uint8Array(entry.size);
  let written = 0;
  const inflate = new Inflate((chunk) => {
    // Stop at the first byte past the declared size: memory never exceeds the checked limit.
    if (written + chunk.byteLength > entry.size) throw lying();
    out.set(chunk, written);
    written += chunk.byteLength;
  });
  try {
    if (compressed.byteLength === 0) inflate.push(compressed, true);
    for (let i = 0; i < compressed.byteLength; i += CHUNK) {
      inflate.push(compressed.subarray(i, i + CHUNK), i + CHUNK >= compressed.byteLength);
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'CoreError') throw error;
    throw integrityError(`${entry.name} is damaged (${(error as Error).message}).`);
  }
  if (written !== entry.size) throw lying();
  return out;
}

/** Name of the first local file header, or undefined if the data doesn't start with one. */
export function firstEntryName(data: Uint8Array): string | undefined {
  if (data.byteLength < 30) return undefined;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== LOCAL_SIG) return undefined;
  const nameLength = view.getUint16(26, true);
  if (30 + nameLength > data.byteLength) return undefined;
  return decoder.decode(data.subarray(30, 30 + nameLength));
}

function findEocd(view: DataView): number {
  // The EOCD record is 22 bytes plus a comment of up to 65,535 bytes, at the very end.
  const last = view.byteLength - 22;
  const first = Math.max(0, last - 0xffff);
  for (let at = last; at >= first; at--) {
    if (view.getUint32(at, true) === EOCD_SIG) return at;
  }
  throw unsupportedFormat("it isn't a zip file.");
}

function formatBytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
