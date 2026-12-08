import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CliError } from './errors.js';
import { HarExistsError, resolveHarTarget, writeHarFile } from './har-file.js';

let dir: string;
let project: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-har-'));
  project = join(dir, 'app');
  await mkdir(project);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const refuses = async (value: string, message: RegExp) => {
  const error = await resolveHarTarget(project, value, 'seed.network').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(CliError);
  expect((error as CliError).exitCode).toBe(2);
  expect((error as CliError).message).toMatch(message);
};

describe('resolveHarTarget', () => {
  it('resolves a path inside the project and says whether it exists', async () => {
    expect(await resolveHarTarget(project, 'seed/network.har', 'seed.network')).toEqual({
      path: join(project, 'seed', 'network.har'),
      exists: false,
    });
    await mkdir(join(project, 'seed'));
    await writeFile(join(project, 'seed', 'network.har'), '{}');
    expect((await resolveHarTarget(project, 'seed/network.har', 'seed.network')).exists).toBe(true);
  });

  it('refuses paths outside the project', async () => {
    await refuses('../network.har', /inside the project/);
    await refuses('seed/../../x.har', /inside the project/);
    await refuses(join(dir, 'x.har'), /inside the project/);
    await refuses('.', /inside the project/);
  });

  it('refuses a linked folder that leads outside the project (junction on Windows)', async () => {
    await mkdir(join(dir, 'outside'));
    await symlink(join(dir, 'outside'), join(project, 'seed'), 'junction');
    await refuses('seed/network.har', /linked folder/);
    await refuses('seed/new/network.har', /linked folder/);
  });

  it('refuses a target that is a link or a folder', async () => {
    await mkdir(join(project, 'seed'));
    await mkdir(join(project, 'seed', 'network.har'));
    await refuses('seed/network.har', /isn't a file/);
    await writeFile(join(project, 'real.har'), '{}');
    await mkdir(join(project, 'linkdir'));
    await symlink(join(project, 'linkdir'), join(project, 'link.har'), 'junction');
    await refuses('link.har', /is a link/);
  });
});

describe('writeHarFile', () => {
  const target = () => join(project, 'seed', 'network.har');
  const leftovers = async () =>
    (await readdir(join(project, 'seed'))).filter((name) => name.endsWith('.tmp'));

  it('create: writes a new file (making its folder) and never replaces one', async () => {
    await writeHarFile(target(), 'one', 'create');
    expect(await readFile(target(), 'utf8')).toBe('one');
    await expect(writeHarFile(target(), 'two', 'create')).rejects.toBeInstanceOf(HarExistsError);
    expect(await readFile(target(), 'utf8')).toBe('one');
    expect(await leftovers()).toEqual([]);
  });

  it('replace: swaps the content in one step, with no temp file left', async () => {
    await writeHarFile(target(), 'one', 'create');
    await writeHarFile(target(), 'two', 'replace');
    expect(await readFile(target(), 'utf8')).toBe('two');
    expect(await leftovers()).toEqual([]);
  });
});
