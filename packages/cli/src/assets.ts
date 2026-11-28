// Files the CLI ships next to its code. This module sits one level below the package root both as
// source (src/assets.ts) and bundled (dist/*.js), so `../assets/` is the package's assets folder.
import { fileURLToPath } from 'node:url';

/** The prebuilt React Native shims the CLI build copies in (spec › Prebuilt shims). */
export const SHIMS_DIR = fileURLToPath(new URL('../assets/rn-shims/', import.meta.url));

/** Dart shim packages, `<plugin>/v<major>/` (Flutter adapter build step 1; filled by M2.4). */
export const DART_SHIMS_DIR = fileURLToPath(new URL('../assets/dart-shims/', import.meta.url));

/** The Roboto fallback font with its LICENSE.txt and NOTICE.md (Flutter build step 3). */
export const FLUTTER_FONTS_DIR = fileURLToPath(
  new URL('../assets/flutter-fonts/', import.meta.url),
);

/** The runtime site (runtime.html, runtime.js, sw.js, __tapframe/…), served on the runtime origin. */
export const RUNTIME_DIR = fileURLToPath(new URL('../assets/runtime/', import.meta.url));

/** The playground page and player.js, served by `tapframe preview`. */
export const PLAYGROUND_DIR = fileURLToPath(new URL('../assets/playground/', import.meta.url));
