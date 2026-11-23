// Lifecycle step 4: fetch the .tapframe file with progress, rejecting files over 50 MB.
import { PlayerError } from './errors.js';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export type Progress = (loaded: number, total: number | undefined) => void;

export async function fetchFile(
  url: string,
  onProgress: Progress = () => undefined,
  fetchImpl: typeof fetch = fetch,
  maxBytes = MAX_FILE_BYTES,
): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetchImpl(url);
  } catch {
    throw new PlayerError('fetch-failed', 'The demo file could not be fetched.');
  }
  if (!res.ok)
    throw new PlayerError('fetch-failed', `The demo file request failed (${res.status}).`);
  const declared = Number(res.headers.get('content-length'));
  const total = Number.isFinite(declared) && declared > 0 ? declared : undefined;
  if (total !== undefined && total > maxBytes) throw tooLarge();
  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) throw tooLarge();
    onProgress(buf.byteLength, total);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    let step: ReadableStreamReadResult<Uint8Array>;
    try {
      step = await reader.read();
    } catch {
      throw new PlayerError('fetch-failed', 'The demo file download was interrupted.');
    }
    if (step.done) break;
    loaded += step.value.byteLength;
    if (loaded > maxBytes) {
      void reader.cancel();
      throw tooLarge();
    }
    chunks.push(step.value);
    onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}

const tooLarge = () => new PlayerError('too-large', 'The demo file is over 50 MB.');
