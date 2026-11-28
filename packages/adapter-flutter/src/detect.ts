// Spec › Flutter adapter › detect.
import { obj, readPubspec, str } from './pubspec.js';

/** `pubspec.yaml` exists and has `flutter: { sdk: flutter }` under `dependencies`. */
export async function detectProject(dir: string): Promise<boolean> {
  const pubspec = await readPubspec(dir);
  return str(obj(obj(pubspec?.dependencies).flutter).sdk) === 'flutter';
}
