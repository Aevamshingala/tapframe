// Monorepo support (M3.3): finding the workspace an app belongs to and the `node_modules` folders
// Node and Metro resolve its packages from. Read only: nothing here writes to the project.
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export type PackageManager = 'npm' | 'yarn' | 'pnpm' | 'bun';

export type Workspace = {
  /** The folder with `pnpm-workspace.yaml` or the `workspaces` package.json. */
  root: string;
  manager: PackageManager;
  /** Member globs, relative to `root` (`!` excludes). */
  patterns: string[];
};

/** Limits for expanding `**` in member globs. */
export const MEMBER_SEARCH = { maxDepth: 6, maxEntries: 20_000 } as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [];

async function readText(path: string): Promise<string | null> {
  try {
    const text = await readFile(path, 'utf8');
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } catch {
    return null;
  }
}

async function isDir(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

const unquote = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2');
const stripComment = (line: string) => line.replace(/\s+#.*$/, '').replace(/^#.*$/, '');

/**
 * `packages` from a `pnpm-workspace.yaml`: a block list (`- 'apps/*'`) or a flow list
 * (`['apps/*']`). Only this key is read, so no YAML parser is needed. Null when there's no
 * `packages` key: pnpm 10 also uses the file for settings in single-package projects.
 */
export function pnpmWorkspacePatterns(yaml: string): string[] | null {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => /^packages\s*:/.test(line));
  if (start === -1) return null;
  const inline = stripComment((lines[start] ?? '').replace(/^packages\s*:/, '')).trim();
  if (inline.startsWith('[')) {
    return inline
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map(unquote)
      .filter((s) => s !== '');
  }
  const patterns: string[] = [];
  for (const raw of lines.slice(start + 1)) {
    const line = stripComment(raw);
    if (line.trim() === '') continue;
    const item = /^\s*-\s+(.+)$/.exec(line);
    if (!item) break; // the next key
    patterns.push(unquote(item[1] ?? ''));
  }
  return patterns;
}

/** `workspaces` from a package.json: an array (npm, yarn, bun) or `{ packages }` (yarn classic). */
export function packageJsonPatterns(pkg: unknown): string[] | null {
  if (!isObj(pkg) || pkg.workspaces === undefined) return null;
  const ws = pkg.workspaces;
  return Array.isArray(ws) ? strings(ws) : isObj(ws) ? strings(ws.packages) : null;
}

/** One glob segment (`*`, `?`, literals) as a regex; names starting with `.` never match a wildcard. */
function segmentRegex(segment: string): RegExp {
  const body = segment
    .split('')
    .map((c) => (c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&')))
    .join('');
  const noDot = segment.startsWith('.') ? '' : '(?!\\.)';
  return new RegExp(`^${noDot}${body}$`, process.platform === 'win32' ? 'i' : '');
}

const normalizePattern = (pattern: string) =>
  pattern
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/package\.json$/, '')
    .replace(/\/+$/, '');

function matchSegments(path: string[], glob: string[]): boolean {
  const [head, ...rest] = glob;
  if (head === undefined) return path.length === 0;
  if (head === '**') {
    for (let i = 0; i <= path.length; i++) {
      if (path[i - 1]?.startsWith('.')) return false; // `**` doesn't enter dot folders
      if (matchSegments(path.slice(i), rest)) return true;
    }
    return false;
  }
  const [first, ...others] = path;
  return first !== undefined && segmentRegex(head).test(first) && matchSegments(others, rest);
}

/**
 * Whether `relPath` (a folder relative to the workspace root, `/`-separated) is a member: it matches
 * a pattern and no `!` pattern. `*`, `?` and `**` are supported; braces and character classes
 * aren't (they're treated as literals).
 */
export function matchesWorkspace(relPath: string, patterns: readonly string[]): boolean {
  const path = relPath.split('/').filter((s) => s !== '' && s !== '.');
  const test = (p: string) => matchSegments(path, normalizePattern(p).split('/').filter(Boolean));
  const include = patterns.filter((p) => !p.startsWith('!'));
  const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  return include.some(test) && !exclude.some(test);
}

/** For a package.json workspace: from the lockfile (pnpm reads only pnpm-workspace.yaml). */
async function packageManagerAt(dir: string): Promise<PackageManager> {
  if (await isFile(join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (await isFile(join(dir, 'yarn.lock'))) return 'yarn';
  if ((await isFile(join(dir, 'bun.lock'))) || (await isFile(join(dir, 'bun.lockb')))) return 'bun';
  return 'npm';
}

/** The workspace manifest in `dir`, if any: `pnpm-workspace.yaml` first, then package.json. */
async function workspaceAt(dir: string): Promise<Workspace | null> {
  const yaml = await readText(join(dir, 'pnpm-workspace.yaml'));
  const fromYaml = yaml === null ? null : pnpmWorkspacePatterns(yaml);
  if (fromYaml?.length) return { root: dir, manager: 'pnpm', patterns: fromYaml };
  const json = await readText(join(dir, 'package.json'));
  if (json === null) return null;
  let pkg: unknown;
  try {
    pkg = JSON.parse(json);
  } catch {
    return null; // not ours to report: only the app's own package.json must be valid
  }
  const patterns = packageJsonPatterns(pkg);
  return patterns?.length ? { root: dir, manager: await packageManagerAt(dir), patterns } : null;
}

/**
 * The workspace the project belongs to, found the way Expo finds it: the nearest folder, from the
 * project up, whose `pnpm-workspace.yaml` or package.json `workspaces` lists the project as a
 * member (the project itself when it's the workspace root). A manifest that doesn't list the
 * project (e.g. a parent repository's own workspace) is skipped. Null when there is none.
 */
export async function findWorkspace(projectDir: string): Promise<Workspace | null> {
  const project = resolve(projectDir);
  for (let dir = project; ; dir = dirname(dir)) {
    const ws = await workspaceAt(dir);
    if (ws) {
      const rel = relative(dir, project).split(sep).join('/');
      if (dir === project || matchesWorkspace(rel, ws.patterns)) return ws;
    }
    if (dirname(dir) === dir) return null;
  }
}

/** `projectDir` and its parent folders up to the workspace root (only the project without one). */
export function resolutionDirs(projectDir: string, workspace: Workspace | null): string[] {
  const project = resolve(projectDir);
  const dirs = [project];
  if (!workspace) return dirs;
  const root = resolve(workspace.root);
  for (let dir = project; dir !== root;) {
    const parent = dirname(dir);
    if (parent === dir) break; // not under the root: only the project
    dirs.push((dir = parent));
  }
  return dirs;
}

/**
 * Where an installed package is, the way Node looks it up from the project: `<dir>/node_modules/
 * <name>` for each folder from the project up to the workspace root, so hoisted packages (npm,
 * yarn, bun, pnpm `node-linker=hoisted`) and pnpm's symlinks (junctions on Windows) into its
 * `.pnpm` store are found. Links are followed. Returns the folder, or null.
 */
export async function findInstalledPackage(
  projectDir: string,
  name: string,
  workspace: Workspace | null,
): Promise<string | null> {
  for (const dir of resolutionDirs(projectDir, workspace)) {
    const candidate = join(dir, 'node_modules', ...name.split('/'));
    if (await isDir(candidate)) return candidate;
  }
  return null;
}

/**
 * The workspace's member package folders (each has a package.json), expanded from its patterns.
 * Wildcards don't match dot folders and `node_modules` is never entered, so build folders
 * (`.tapframe/`) are never members. `**` is bounded by MEMBER_SEARCH.
 */
export async function workspaceMembers(workspace: Workspace): Promise<string[]> {
  const root = resolve(workspace.root);
  const found = new Set<string>();
  let seen = 0;
  const subdirs = async (dir: string): Promise<string[]> => {
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      seen += entries.length;
      return entries
        .filter((e) => e.isDirectory() && e.name !== 'node_modules' && !e.name.startsWith('.'))
        .map((e) => e.name);
    } catch {
      return [];
    }
  };
  const expand = async (dir: string, glob: string[], depth: number): Promise<void> => {
    if (seen > MEMBER_SEARCH.maxEntries || depth > MEMBER_SEARCH.maxDepth) return;
    const [head, ...rest] = glob;
    if (head === undefined) {
      if (await isFile(join(dir, 'package.json'))) found.add(dir);
    } else if (head === '**') {
      await expand(dir, rest, depth);
      for (const name of await subdirs(dir)) await expand(join(dir, name), glob, depth + 1);
    } else if (!/[*?]/.test(head)) {
      if (head !== 'node_modules' && head !== '..') await expand(join(dir, head), rest, depth + 1);
    } else {
      const re = segmentRegex(head);
      for (const name of await subdirs(dir)) {
        if (re.test(name)) await expand(join(dir, name), rest, depth + 1);
      }
    }
  };
  for (const pattern of workspace.patterns) {
    if (pattern.startsWith('!')) continue;
    await expand(root, normalizePattern(pattern).split('/').filter(Boolean), 0);
  }
  return [...found].filter((dir) => {
    const rel = relative(root, dir);
    return (
      rel !== '' &&
      !rel.startsWith('..') &&
      !isAbsolute(rel) &&
      matchesWorkspace(rel.split(sep).join('/'), workspace.patterns)
    );
  });
}

/** What the build's Metro config adds for an app inside a workspace. */
export type MonorepoPaths = {
  /** Folders outside the project that Metro must crawl. */
  watchFolders: string[];
  /** Extra `node_modules` folders for `resolver.nodeModulesPaths`. */
  nodeModulesPaths: string[];
};

/**
 * Metro serves only files under the project root and `watchFolders`, and the build's project root
 * is the temp workspace, which Expo doesn't see as a workspace member (DECISIONS M3.3). So, as
 * Expo's own `getDefaultConfig` does for the real project: watch the `node_modules` folders above
 * the project up to the workspace root (hoisted packages, pnpm's store) and every other member
 * package (where workspace links point), and add those `node_modules` folders after the
 * workspace's own for `nodeModulesPaths`. Never the project itself or a folder containing it (that
 * would crawl the temp workspace twice). Only folders that exist. Null outside a workspace.
 */
export async function monorepoPaths(
  projectDir: string,
  workDir: string,
  workspace: Workspace | null,
): Promise<MonorepoPaths | null> {
  if (!workspace) return null;
  const project = resolve(projectDir);
  const contains = (parent: string, child: string) => {
    const rel = relative(parent, child);
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  };
  const above: string[] = [];
  for (const dir of resolutionDirs(project, workspace).slice(1)) {
    const modules = join(dir, 'node_modules');
    if (await isDir(modules)) above.push(modules);
  }
  const members = (await workspaceMembers(workspace)).filter((dir) => !contains(dir, project));
  const nodeModulesPaths = [join(resolve(workDir), 'node_modules'), ...above];
  return { watchFolders: [...new Set([...above, ...members])], nodeModulesPaths };
}
