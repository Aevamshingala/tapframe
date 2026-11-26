// In-memory key/value store for the `storage` and `secure-storage` shims. A reset reloads the app
// page, which starts a fresh store from the seed again (spec: cleared on reset).
export function keyValueStore(seed: Record<string, string>) {
  const m = new Map(Object.entries(seed));
  return {
    get: (key: unknown) => m.get(String(key)) ?? null,
    set: (key: unknown, value: unknown) => void m.set(String(key), String(value)),
    remove: (key: unknown) => void m.delete(String(key)),
    keys: () => [...m.keys()],
    clear: () => m.clear(),
  };
}
