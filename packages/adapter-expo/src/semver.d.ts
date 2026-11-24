// The part of semver@7 this package uses (it ships no types; @types/semver would be one more dependency).
declare module 'semver' {
  export function satisfies(
    version: string,
    range: string,
    options?: { includePrerelease?: boolean },
  ): boolean;
  export function validRange(range: string): string | null;
}
