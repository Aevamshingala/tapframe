import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CoreError } from './errors.js';

/**
 * Reads every file under `dir` into a map keyed by POSIX path (`prefix` + relative path),
 * sorted by path. Symlinks (and Windows junctions) are rejected: a .tapframe file has none.
 */
export async function readDirFiles(dir: string, prefix = ''): Promise<Map<string, Uint8Array>> {
  const found: [string, Uint8Array][] = [];
  await walk(dir, prefix, found);
  found.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return new Map(found);
}

async function walk(dir: string, prefix: string, out: [string, Uint8Array][]): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const zipPath = prefix + entry.name;
    const full = join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      throw new CoreError(
        'symlink',
        `Symlinks aren't allowed in a .tapframe file: ${zipPath}.`,
        'Replace the link with a copy of the file or folder it points to, then build again.',
      );
    }
    if (entry.isDirectory()) await walk(full, zipPath + '/', out);
    else if (entry.isFile()) out.push([zipPath, new Uint8Array(await readFile(full))]);
  }
}
