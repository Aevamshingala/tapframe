// Version numbers of Flutter and of pub packages. Only major.minor.patch matters here, so a small
// parser replaces a semver dependency.

export type Version = { major: number; minor: number; patch: number; pre: boolean };

/** `3.22.3`, `1.1.2+3` (build metadata), `3.24.0-0.1.pre` (pre-release). Null when not a version. */
export function parseVersion(text: string): Version | null {
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?\s*$/.exec(text);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] !== undefined };
}

/** True when `version` is `min` or newer. A pre-release of `min` itself counts as older. */
export function atLeast(version: Version, min: Version): boolean {
  const a = [version.major, version.minor, version.patch];
  const b = [min.major, min.minor, min.patch];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return !version.pre || min.pre;
}

/**
 * The "major" pub treats as breaking (caret semantics): `1` for 1.1.2, but `0.8` for 0.8.9, since
 * `^0.8.9` means `>=0.8.9 <0.9.0`. Shown as `1.x` / `0.8.x` (spec › scan rule 2).
 */
export function majorLabel(text: string): string | null {
  const v = parseVersion(text);
  if (!v) return null;
  return v.major === 0 ? `0.${v.minor}` : String(v.major);
}
