// The Dart shims in dart/tapframe_shims/ against the registry (M2.4). Runs without Flutter: the
// Dart side (analyze, tests) is `pnpm dart:check`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { majorLabel, REGISTRY } from './index.js';

const DART = fileURLToPath(new URL('../../../dart/', import.meta.url));
const SHIMS = join(DART, 'tapframe_shims');
const BRIDGE = join(SHIMS, '_bridge', 'lib');

type Source = { package: string; version: string; sha256: string };
type VendorEntry = { major: string; sources: Source[]; patches: { file: string }[] };
const vendor = JSON.parse(readFileSync(join(DART, 'tool', 'vendor.json'), 'utf8')) as {
  plugins: Record<string, VendorEntry>;
};

type Pubspec = {
  name: string;
  version: string;
  dependencies?: Record<string, unknown>;
  flutter?: {
    plugin?: { platforms?: Record<string, { pluginClass?: string; fileName?: string }> };
  };
};
const pubspecOf = (dir: string) =>
  parse(readFileSync(join(dir, 'pubspec.yaml'), 'utf8'), { schema: 'failsafe' }) as Pubspec;

const shimDirs = Object.entries(REGISTRY).flatMap(([plugin, entry]) =>
  entry.majors.map((major) => ({ plugin, major, dir: join(SHIMS, plugin, `v${major}`) })),
);

// The first stable Flutter shipping each Dart minor (flutter.dev release notes).
const FLUTTER_FOR_DART: Record<string, string> = {
  '3.3': '3.19.0',
  '3.4': '3.22.0',
  '3.5': '3.24.0',
  '3.6': '3.27.0',
  '3.7': '3.29.0',
  '3.8': '3.32.0',
  '3.9': '3.35.0',
  '3.10': '3.38.0',
  '3.11': '3.41.0',
  '3.12': '3.44.0',
};
const floorOf = (v: unknown) => /(?:\^|>=\s*)(\d+\.\d+\.\d+)/.exec(String(v ?? ''))?.[1];
const cmp = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x![i] !== y![i]) return x![i]! - y![i]!;
  return 0;
};

describe('dart/tapframe_shims', () => {
  it('has exactly one folder per registry plugin, and one v<major> per listed major', () => {
    const folders = readdirSync(SHIMS).filter((d) => !d.startsWith('_') && !d.startsWith('.'));
    expect(folders.sort()).toEqual(Object.keys(REGISTRY).sort());
    for (const [plugin, entry] of Object.entries(REGISTRY)) {
      const majors = readdirSync(join(SHIMS, plugin)).filter((d) => /^v\d/.test(d));
      expect(majors.sort(), plugin).toEqual(entry.majors.map((m) => `v${m}`).sort());
    }
  });

  it.each(shimDirs)(
    '$plugin v$major: the registry minimum (shown by doctor) matches the shim pubspec',
    ({ plugin, major, dir }) => {
      const env = (pubspecOf(dir) as Pubspec & { environment?: Record<string, string> })
        .environment;
      const dart = floorOf(env?.sdk);
      const flutter = floorOf(env?.flutter);
      const req = REGISTRY[plugin]!.requires[major];
      expect(req, plugin).toBeDefined();
      expect(req!.dart).toBe(dart);
      const forDart = FLUTTER_FOR_DART[dart!.split('.').slice(0, 2).join('.')];
      expect(forDart, `Flutter for Dart ${dart}`).toBeDefined();
      const expected = cmp(flutter!, forDart!) >= 0 ? flutter : forDart;
      expect(req!.flutter).toBe(expected);
    },
  );

  it.each(shimDirs)(
    '$plugin v$major: named after the plugin, one web plugin that registers itself',
    ({ plugin, major, dir }) => {
      const pubspec = pubspecOf(dir);
      expect(pubspec.name).toBe(plugin);
      expect(majorLabel(pubspec.version)).toBe(major);
      const platforms = pubspec.flutter?.plugin?.platforms ?? {};
      expect(Object.keys(platforms)).toEqual(['web']);
      const { pluginClass, fileName } = platforms.web!;
      const source = readFileSync(join(dir, 'lib', fileName!), 'utf8');
      expect(source).toContain(`class ${pluginClass} `);
      expect(source).toMatch(/static void registerWith\(\[Object\? registrar\]\)/);
    },
  );

  it.each(shimDirs)(
    '$plugin v$major: depends on no other web implementation',
    ({ plugin, dir }) => {
      // A *_web / *_for_web package would register its own web plugin after the shim's and win.
      const deps = Object.keys(pubspecOf(dir).dependencies ?? {});
      expect(
        deps.filter((d) => /_(for_)?web$/.test(d)),
        plugin,
      ).toEqual([]);
    },
  );

  it.each(shimDirs)('$plugin v$major: carries an identical copy of the bridge', ({ dir }) => {
    for (const file of readdirSync(BRIDGE)) {
      const copy = join(dir, 'lib', 'src', 'tapframe', 'bridge', file);
      expect(existsSync(copy), `${copy} (run node dart/tool/sync-bridge.mjs)`).toBe(true);
      expect(
        readFileSync(copy, 'utf8'),
        `${copy} differs (run node dart/tool/sync-bridge.mjs)`,
      ).toBe(readFileSync(join(BRIDGE, file), 'utf8'));
    }
  });

  it.each(shimDirs)(
    '$plugin v$major: vendor.json, LICENSE and NOTICE.md agree',
    ({ plugin, major, dir }) => {
      const entry = vendor.plugins[plugin]!;
      expect(entry.major).toBe(major);
      expect(pubspecOf(dir).version).toBe(entry.sources[0]!.version);
      const notice = readFileSync(join(dir, 'NOTICE.md'), 'utf8');
      for (const s of entry.sources) {
        expect(notice).toContain(`| ${s.version} | \`${s.sha256}\` |`);
      }
      expect(notice).toContain("Tapframe's own licensing is separate");
      expect(notice.match(/^- `lib\/[^`]+`: /gm) ?? []).toHaveLength(entry.patches.length);
      // Upstream licences only, in the file flutter build reads into assets/NOTICES (one LICENSE;
      // several sources: `<package>\n\n<text>` chunks split by 80 hyphens, DECISIONS M2.4-i).
      expect(readdirSync(dir).filter((f) => /^(LICENSE|NOTICES)[.]?/.test(f))).toEqual(['LICENSE']);
      const license = readFileSync(join(dir, 'LICENSE'), 'utf8');
      const chunks = license.split(`\n${'-'.repeat(80)}\n`);
      if (entry.sources.length > 1) {
        expect(chunks.map((c) => c.slice(0, c.indexOf('\n\n')))).toEqual(
          entry.sources.map((s) => s.package),
        );
      }
      expect(license).toMatch(/copyright/i);
    },
  );

  it('vendor.json lists the registry plugins only', () => {
    expect(Object.keys(vendor.plugins).sort()).toEqual(Object.keys(REGISTRY).sort());
  });
});
