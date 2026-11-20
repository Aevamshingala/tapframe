import { CoreError } from './errors.js';

/**
 * Throws unless `path` is a safe zip entry path: POSIX, relative, no `..` or `.` segments,
 * no empty segments, no backslashes, drive letters or NUL bytes.
 */
export function assertSafePath(path: string): void {
  const problem = unsafeReason(path);
  if (problem) {
    throw new CoreError(
      'unsafe-path',
      `Unsafe path in a .tapframe file: "${path}" (${problem}).`,
      'Paths must be relative POSIX paths inside the build, without "..".',
    );
  }
}

function unsafeReason(path: string): string | undefined {
  if (path === '') return 'empty path';
  if (path.includes('\0')) return 'contains a NUL byte';
  if (path.includes('\\')) return 'contains a backslash';
  if (path.startsWith('/')) return 'absolute path';
  if (/^[A-Za-z]:/.test(path)) return 'drive letter';
  for (const segment of path.split('/')) {
    if (segment === '..') return 'contains ".."';
    if (segment === '.') return 'contains "."';
    if (segment === '') return 'empty segment';
  }
  return undefined;
}
