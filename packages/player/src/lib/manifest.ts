// Session flow step 1 (M1.5-b): before creating the iframe, the player reads `manifest.json` from
// the zip, only to decide `allow="camera"`. The runtime still validates the whole file. No zip
// library: the central directory is read by hand and a deflated entry is inflated with the
// browser's DecompressionStream. Anything unexpected → null (no camera).

/** manifest.json is small; refuse to inflate anything larger (zip bombs). */
export const MAX_MANIFEST_BYTES = 256 * 1024;
const NAME = 'manifest.json';
const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export type Inflate = (data: Uint8Array, maxBytes: number) => Promise<Uint8Array | null>;

export async function readManifest(
  buffer: ArrayBuffer,
  inflate: Inflate = inflateRaw,
): Promise<Obj | null> {
  try {
    const entry = findEntry(new DataView(buffer));
    if (!entry) return null;
    const raw = new Uint8Array(buffer, entry.start, entry.size);
    const bytes = entry.method === 0 ? raw : await inflate(raw, MAX_MANIFEST_BYTES);
    if (!bytes || bytes.byteLength > MAX_MANIFEST_BYTES) return null;
    const json: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return isObj(json) ? json : null;
  } catch {
    return null;
  }
}

/** Spec › Shims: the camera shim's `webcam: true` option. */
export function webcamEnabled(manifest: Obj | null): boolean {
  const shims = manifest?.shims;
  if (!isObj(shims)) return false;
  return Object.values(shims).some(
    (s) => isObj(s) && s.shim === 'camera' && isObj(s.options) && s.options.webcam === true,
  );
}

/** Where manifest.json's data is, from the central directory (no zip64, stored or deflated). */
function findEntry(v: DataView): { start: number; size: number; method: number } | null {
  const len = v.byteLength;
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let at = v.getUint32(eocd + 16, true);
  for (let n = 0; n < count && at + 46 <= len; n++) {
    if (v.getUint32(at, true) !== CENTRAL) return null;
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true);
    const next = at + 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (nameLen === NAME.length && ascii(v, at + 46, nameLen) === NAME) {
      if ((method !== 0 && method !== 8) || size > MAX_MANIFEST_BYTES) return null;
      const local = v.getUint32(at + 42, true);
      if (local + 30 > len || v.getUint32(local, true) !== LOCAL) return null;
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      return start + size <= len ? { start, size, method } : null;
    }
    at = next;
  }
  return null;
}

function ascii(v: DataView, at: number, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(at + i));
  return s;
}

/** Raw deflate via DecompressionStream, stopping as soon as the output passes `maxBytes`. */
async function inflateRaw(data: Uint8Array, maxBytes: number): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== 'function') return null;
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}
