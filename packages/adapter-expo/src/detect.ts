// Spec › Expo / React Native adapter › detect.
import { CoreError } from '@tapframe/core';
import { dependencyNames, readPackageJson, resolveFromProject } from './project.js';

/** `expo` in dependencies → expo; else `react-native` and `react-native-web` → react-native. */
export async function detectProject(dir: string): Promise<'expo' | 'react-native' | false> {
  const deps = new Set(dependencyNames(await readPackageJson(dir)));
  if (deps.has('expo')) return 'expo';
  if (deps.has('react-native') && deps.has('react-native-web')) return 'react-native';
  return false;
}

export const BARE_RN_WITHOUT_EXPO =
  "This React Native project doesn't have the 'expo' package, which Tapframe needs to build for web. Install expo in the project, then run tapframe build again.";

/** Bare React Native builds only with the `expo` package installed (the build runs `npx expo export`). */
export function assertExpoInstalled(dir: string): void {
  if (resolveFromProject(dir, 'expo') === null) {
    throw new CoreError('unsupported-project', BARE_RN_WITHOUT_EXPO);
  }
}
