// The plant list, kept in AsyncStorage under one key as JSON. In a Tapframe demo AsyncStorage is the
// `storage` shim: seeded from demo/storage.json, kept for the session, reset on restart.
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Plant = {
  id: string;
  name: string;
  species: string;
  /** Local date (YYYY-MM-DD) of the last watering, or null. */
  lastWatered: string | null;
  /** "lat, lon" where the plant was added, when the owner tagged it. */
  place?: string;
};

const KEY = 'plants';

export const TIP_URL = 'https://api.sample.test/v1/tips/today';

export async function loadPlants(): Promise<Plant[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? (list as Plant[]) : [];
  } catch {
    return [];
  }
}

export async function savePlants(plants: Plant[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(plants));
}

export async function updatePlant(id: string, change: Partial<Plant>): Promise<Plant[]> {
  const plants = (await loadPlants()).map((p) => (p.id === id ? { ...p, ...change } : p));
  await savePlants(plants);
  return plants;
}

/** Today as YYYY-MM-DD in local time. */
export function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function wateredLabel(plant: Plant): string {
  if (!plant.lastWatered) return 'Not watered yet';
  return plant.lastWatered === today() ? 'Watered today' : `Watered ${plant.lastWatered}`;
}

/** A short id from the name, unique within the list. */
export function newId(name: string, plants: Plant[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'plant';
  let id = base;
  for (let n = 2; plants.some((p) => p.id === id); n++) id = `${base}-${n}`;
  return id;
}

export const colors = {
  bg: '#f4f7f2',
  card: '#ffffff',
  ink: '#1d2b1f',
  muted: '#5d6b5f',
  leaf: '#2f7d4f',
  leafSoft: '#e3f1e7',
  border: '#d9e3da',
};
