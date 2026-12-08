// `tapframe record` (M3.2), the file part: where the HAR goes (inside the project, never through a
// link) and how it is written (a temp file in the same folder, then a no-clobber link or an atomic
// rename), so an interrupted save never leaves a half-written HAR.
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, lstat, mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { projectPath } from './commands/build.js';
import { CliError, EXIT } from './errors.js';

/** Where the recording goes when `seed.network` isn't set (spec › Commands). */
export const DEFAULT_HAR_PATH = 'seed/network.har';

/** The target already exists and `create` mode never replaces a file. */
export class HarExistsError extends Error {
  override readonly name = 'HarExistsError';
}

const inside = (root: string, path: string) => {
  const rel = relative(root, path);
  return rel === '' || (!rel.startsWith('..') && !rel.split(sep).includes('..'));
};

/**
 * The HAR path from the config (`field`), resolved inside the project. Refuses a path that leaves
 * the project, also through a linked folder (junction or symlink), and a target that is a link or
 * a folder. `exists` says whether a file is already there.
 */
export async function resolveHarTarget(
  projectDir: string,
  value: string,
  field: string,
): Promise<{ path: string; exists: boolean }> {
  const path = projectPath(projectDir, value, field);
  const root = await realpath(resolve(projectDir));
  // The nearest folder that exists must really be inside the project.
  let dir = dirname(path);
  for (;;) {
    const info = await lstat(dir).catch(() => undefined);
    if (info) break;
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  const real = await realpath(dir).catch(() => dir);
  if (!inside(root, real)) {
    throw new CliError(
      EXIT.invalid,
      `${field}: "${value}" leads outside the project through a linked folder.`,
      'Use a path to a real folder inside the project, e.g. "seed/network.har".',
    );
  }
  const info = await lstat(path).catch(() => undefined);
  if (info?.isSymbolicLink()) {
    throw new CliError(
      EXIT.invalid,
      `${field}: "${value}" is a link; tapframe record only writes real files.`,
      'Remove the link or point seed.network at another path.',
    );
  }
  if (info && !info.isFile()) {
    throw new CliError(
      EXIT.invalid,
      `${field}: "${value}" isn't a file.`,
      'Point seed.network at a .har file path, e.g. "seed/network.har".',
    );
  }
  return { path, exists: info !== undefined };
}

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Writes `text` to `path` atomically. `create` never replaces an existing file (HarExistsError);
 * `replace` swaps the file in one rename (retried briefly: Windows locks files that are open).
 */
export async function writeHarFile(
  path: string,
  text: string,
  mode: 'create' | 'replace',
): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`);
  await writeFile(tmp, text, { flag: 'wx' });
  try {
    if (mode === 'create') {
      try {
        // A hard link fails if the target exists, so nothing is ever replaced.
        await link(tmp, path);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') throw new HarExistsError(path);
        // File systems without hard links (FAT, some network drives): exclusive copy.
        try {
          await copyFile(tmp, path, constants.COPYFILE_EXCL);
        } catch (copyError) {
          if ((copyError as NodeJS.ErrnoException).code === 'EEXIST')
            throw new HarExistsError(path);
          throw copyError;
        }
      }
      return;
    }
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, path);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? '';
        if (!RETRY_CODES.has(code) || attempt >= 9) throw error;
        await sleep(100);
      }
    }
  } finally {
    await rm(tmp, { force: true });
  }
}
