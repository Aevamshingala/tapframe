import { existsSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createWorkspace, removeWorkspace, WORKSPACE_EXCLUDES } from './workspace.js';
import { tempDir } from './test-helpers.js';

async function makeProject(): Promise<string> {
  const dir = await tempDir();
  await writeFile(join(dir, 'package.json'), '{"name":"demo"}');
  await writeFile(join(dir, 'app.json'), '{"expo":{}}');
  await mkdir(join(dir, 'src', 'build'), { recursive: true }); // nested "build" is source, not output
  await writeFile(join(dir, 'src', 'App.tsx'), 'export default 1');
  await writeFile(join(dir, 'src', 'build', 'keep.ts'), 'keep');
  for (const name of WORKSPACE_EXCLUDES) {
    await mkdir(join(dir, name), { recursive: true });
    await writeFile(join(dir, name, 'marker.txt'), name);
  }
  return dir;
}

/** Every path under `dir` with its contents, skipping `.tapframe`. */
async function snapshot(
  dir: string,
  root = dir,
  out: Record<string, string> = {},
): Promise<Record<string, string>> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(root, full);
    if (rel === '.tapframe') continue;
    if (entry.isDirectory()) await snapshot(full, root, out);
    else out[rel] = await readFile(full, 'utf8');
  }
  return out;
}

describe('createWorkspace', () => {
  it('copies the project into .tapframe/build-<id>, honouring the exclude list', async () => {
    const project = await makeProject();
    const workDir = await createWorkspace({ projectDir: project, buildId: 'abc123' });

    expect(workDir).toBe(join(project, '.tapframe', 'build-abc123'));
    expect((await readdir(workDir)).sort()).toEqual(['app.json', 'package.json', 'src']);
    expect(await readFile(join(workDir, 'src', 'build', 'keep.ts'), 'utf8')).toBe('keep');
  });

  it('never writes outside .tapframe/', async () => {
    const project = await makeProject();
    const before = await snapshot(project);
    const workDir = await createWorkspace({
      projectDir: project,
      buildId: 'w1',
      linkNodeModules: true,
    });
    await writeFile(join(workDir, 'app.json'), '{"changed":true}');
    expect(await snapshot(project)).toEqual(before);
    expect(await readdir(join(project, '.tapframe'))).toContain('build-w1');
  });

  it('links node_modules when asked (junction on Windows) and removes only the link', async () => {
    const project = await makeProject();
    const workDir = await createWorkspace({
      projectDir: project,
      buildId: 'link1',
      linkNodeModules: true,
    });

    const link = join(workDir, 'node_modules');
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
    expect(await readFile(join(link, 'marker.txt'), 'utf8')).toBe('node_modules');

    await removeWorkspace(project, workDir);
    expect(existsSync(workDir)).toBe(false);
    expect(await readFile(join(project, 'node_modules', 'marker.txt'), 'utf8')).toBe(
      'node_modules',
    );
  });

  it('does not link node_modules by default', async () => {
    const project = await makeProject();
    const workDir = await createWorkspace({ projectDir: project, buildId: 'nolink' });
    expect(existsSync(join(workDir, 'node_modules'))).toBe(false);
  });

  it.each(['../escape', 'a/b', '', 'x'.repeat(65), 'a b'])(
    'rejects the build id %j',
    async (buildId) => {
      const project = await makeProject();
      await expect(createWorkspace({ projectDir: project, buildId })).rejects.toMatchObject({
        code: 'unsafe-workspace',
      });
    },
  );

  it('refuses to reuse an existing build folder', async () => {
    const project = await makeProject();
    await createWorkspace({ projectDir: project, buildId: 'dup' });
    await expect(createWorkspace({ projectDir: project, buildId: 'dup' })).rejects.toMatchObject({
      code: 'unsafe-workspace',
    });
  });
});

describe('removeWorkspace', () => {
  it.each([
    ['the project itself', (p: string) => p],
    ['the .tapframe folder', (p: string) => join(p, '.tapframe')],
    ['a folder outside the project', (p: string) => join(p, '..')],
    ['a non-build folder in .tapframe', (p: string) => join(p, '.tapframe', 'cache')],
    ['a nested folder in a build', (p: string) => join(p, '.tapframe', 'build-x', 'src')],
  ])('refuses to delete %s', async (_label, target) => {
    const project = await makeProject();
    await expect(removeWorkspace(project, target(project))).rejects.toMatchObject({
      code: 'unsafe-workspace',
    });
    expect(existsSync(join(project, 'package.json'))).toBe(true);
  });
});
