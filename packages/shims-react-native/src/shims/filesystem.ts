// `filesystem` shim → expo-file-system (the classic API; from SDK 54 it lives at
// `expo-file-system/legacy`, which the metro resolver maps here too). An in-memory file tree: the
// document dir is `file:///demo/documents/`, the cache dir `file:///demo/cache/`. Files under
// `seed/files/` appear in the document dir: they're fetched from `/__seed/files/<path>` the first
// time they're read. Errors the real module throws resolve quietly instead (a shim never throws).
import { seedFileUrl } from '@tapframe/bridge-client';
import { asyncFn, isObject, str } from '../lib/fn.js';

const MODULE = 'expo-file-system';
const ROOT = 'file:///demo/';

export const documentDirectory = `${ROOT}documents/`;
export const cacheDirectory = `${ROOT}cache/`;
export const bundleDirectory = null;

export const EncodingType = { UTF8: 'utf8', Base64: 'base64' } as const;

type FileEntry = { bytes: Uint8Array; modified: number };

const files = new Map<string, FileEntry>();
const dirs = new Set<string>(['', 'documents', 'cache']);

/** `file:///demo/a/./b/../c` → `a/c`; null outside the demo tree. */
function demoPath(uri: unknown): string | null {
  const s = str(uri);
  if (!s.startsWith(ROOT) && s !== ROOT.slice(0, -1)) return null;
  const out: string[] = [];
  for (const seg of s.slice(ROOT.length).split(/[?#]/)[0]!.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(decodeSafe(seg));
  }
  return out.join('/');
}

function decodeSafe(seg: string) {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

const parent = (path: string) => path.split('/').slice(0, -1).join('/');

function addDirs(path: string) {
  for (let p = path; p !== ''; p = parent(p)) dirs.add(p);
}

function put(path: string, bytes: Uint8Array) {
  addDirs(parent(path));
  files.set(path, { bytes, modified: Date.now() });
}

/** A file from the tree, or from `seed/files/` the first time a document-dir path is read. */
async function load(path: string): Promise<FileEntry | null> {
  const known = files.get(path);
  if (known || dirs.has(path) || !path.startsWith('documents/')) return known ?? null;
  try {
    const res = await fetch(seedFileUrl(path.slice('documents/'.length)));
    if (!res.ok) return null;
    put(path, new Uint8Array(await res.arrayBuffer()));
    return files.get(path) ?? null;
  } catch {
    return null;
  }
}

const encoding = (options: unknown) =>
  isObject(options) && options.encoding === EncodingType.Base64 ? 'base64' : 'utf8';

function toBase64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export const readAsStringAsync = asyncFn(
  MODULE,
  'readAsStringAsync',
  async (fileUri: string, options?: { encoding?: string }) => {
    const path = demoPath(fileUri);
    const file = path === null ? null : await load(path);
    if (!file) return '';
    return encoding(options) === 'base64'
      ? toBase64(file.bytes)
      : new TextDecoder().decode(file.bytes);
  },
  () => '',
);

export const writeAsStringAsync = asyncFn(
  MODULE,
  'writeAsStringAsync',
  (fileUri: string, contents: string, options?: { encoding?: string }) => {
    const path = demoPath(fileUri);
    if (path === null || path === '' || dirs.has(path)) return;
    const text = String(contents ?? '');
    put(path, encoding(options) === 'base64' ? fromBase64(text) : new TextEncoder().encode(text));
  },
  () => undefined,
);

export const getInfoAsync = asyncFn(
  MODULE,
  'getInfoAsync',
  async (fileUri: string) => {
    const uri = str(fileUri);
    const path = demoPath(uri);
    if (path !== null && dirs.has(path)) {
      return { exists: true, isDirectory: true, uri, size: 0, modificationTime: Date.now() / 1000 };
    }
    const file = path === null ? null : await load(path);
    if (!file) return { exists: false, isDirectory: false, uri };
    return {
      exists: true,
      isDirectory: false,
      uri,
      size: file.bytes.length,
      modificationTime: file.modified / 1000,
    };
  },
  () => ({ exists: false, isDirectory: false, uri: '' }),
);

export const deleteAsync = asyncFn(
  MODULE,
  'deleteAsync',
  (fileUri: string) => {
    const path = demoPath(fileUri);
    if (path === null || path === '') return;
    files.delete(path);
    const prefix = path + '/';
    for (const p of [...files.keys()]) if (p.startsWith(prefix)) files.delete(p);
    if (path !== 'documents' && path !== 'cache') {
      for (const d of [...dirs]) if (d === path || d.startsWith(prefix)) dirs.delete(d);
    }
  },
  () => undefined,
);

export const makeDirectoryAsync = asyncFn(
  MODULE,
  'makeDirectoryAsync',
  (fileUri: string) => {
    const path = demoPath(fileUri);
    if (path !== null && !files.has(path)) addDirs(path);
  },
  () => undefined,
);

/** Names of the directory's direct children (seed files show once they've been read). */
export const readDirectoryAsync = asyncFn(
  MODULE,
  'readDirectoryAsync',
  (fileUri: string) => {
    const path = demoPath(fileUri);
    if (path === null || !dirs.has(path)) return [];
    const prefix = path === '' ? '' : path + '/';
    const names = new Set<string>();
    for (const p of [...files.keys(), ...dirs]) {
      if (p !== path && p.startsWith(prefix)) names.add(p.slice(prefix.length).split('/')[0]!);
    }
    return [...names];
  },
  () => [],
);

/** Copies within the tree, or from a URL (e.g. the camera shim's photo) into it. */
async function copy(from: unknown, to: unknown, move: boolean) {
  const target = demoPath(to);
  if (target === null || target === '') return;
  const source = demoPath(from);
  if (source !== null) {
    const file = await load(source);
    if (!file) return;
    put(target, file.bytes.slice());
    if (move) files.delete(source);
    return;
  }
  const res = await fetch(str(from));
  if (res.ok) put(target, new Uint8Array(await res.arrayBuffer()));
}

export const copyAsync = asyncFn(
  MODULE,
  'copyAsync',
  (options: { from: string; to: string }) =>
    isObject(options) ? copy(options.from, options.to, false) : undefined,
  () => undefined,
);

export const moveAsync = asyncFn(
  MODULE,
  'moveAsync',
  (options: { from: string; to: string }) =>
    isObject(options) ? copy(options.from, options.to, true) : undefined,
  () => undefined,
);
