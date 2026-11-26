import { cp, lstat, mkdir, readdir, rm, symlink, unlink } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { CoreError } from './errors.js';

/** Top-level folders never copied into the workspace (build pipeline step 3). */
export const WORKSPACE_EXCLUDES: readonly string[] = [
  'node_modules',
  '.git',
  'build',
  'dist',
  '.dart_tool',
  'ios',
  'android',
  '.tapframe',
];

export type CreateWorkspaceOptions = {
  projectDir: string;
  buildId: string;
  /** Link the project's `node_modules` into the workspace (Expo). A junction on Windows, a symlink elsewhere. */
  linkNodeModules?: boolean;
};

/**
 * Copies the project into `<project>/.tapframe/build-<buildId>/`. Reads the real project only;
 * every write goes inside that folder.
 */
export async function createWorkspace(options: CreateWorkspaceOptions): Promise<string> {
  const projectDir = resolve(options.projectDir);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(options.buildId)) {
    throw new CoreError('unsafe-workspace', `Invalid build id "${options.buildId}".`);
  }
  const workDir = join(projectDir, '.tapframe', `build-${options.buildId}`);
  assertInsideTapframe(projectDir, workDir);

  if (await exists(workDir)) {
    throw new CoreError(
      'unsafe-workspace',
      `The build folder ${workDir} already exists.`,
      'Delete it, or run the build again (each build gets a new id).',
    );
  }
  await mkdir(workDir, { recursive: true });

  // Copy entry by entry: copying the project root at once fails, because the workspace is inside it.
  for (const entry of await readdir(projectDir)) {
    if (WORKSPACE_EXCLUDES.includes(entry)) continue;
    await cp(join(projectDir, entry), join(workDir, entry), {
      recursive: true,
      verbatimSymlinks: true,
      errorOnExist: true,
    });
  }

  const nodeModules = join(projectDir, 'node_modules');
  if (options.linkNodeModules && (await exists(nodeModules))) {
    await symlink(
      nodeModules,
      join(workDir, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  }
  return workDir;
}

/** Deletes a workspace made by `createWorkspace`, removing the `node_modules` link without following it. */
export async function removeWorkspace(projectDir: string, workDir: string): Promise<void> {
  const root = resolve(projectDir);
  const dir = resolve(workDir);
  assertInsideTapframe(root, dir);
  if (!basename(dir).startsWith('build-') || dirname(dir) !== join(root, '.tapframe')) {
    throw new CoreError(
      'unsafe-workspace',
      `Refusing to delete ${dir}: it isn't a Tapframe build folder.`,
    );
  }

  const link = join(dir, 'node_modules');
  const stat = await lstat(link).catch(() => undefined);
  if (stat?.isSymbolicLink()) await unlink(link);
  // Windows: a just-exited build (Metro workers, antivirus) can hold files briefly (EBUSY/EPERM);
  // Node's rm retries those with a linear backoff.
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

function assertInsideTapframe(projectDir: string, dir: string): void {
  const rel = relative(join(projectDir, '.tapframe'), dir);
  if (rel === '' || rel.startsWith('..') || rel.split(sep).includes('..') || resolve(dir) !== dir) {
    throw new CoreError(
      'unsafe-workspace',
      `Refusing to use ${dir}: it isn't inside ${join(projectDir, '.tapframe')}.`,
    );
  }
}

async function exists(path: string): Promise<boolean> {
  return (await lstat(path).catch(() => undefined)) !== undefined;
}
