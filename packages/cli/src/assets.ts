// Files the CLI ships next to its code. This module sits one level below the package root both as
// source (src/assets.ts) and bundled (dist/*.js), so `../assets/` is the package's assets folder.
import { fileURLToPath } from 'node:url';

/** The prebuilt React Native shims the CLI build copies in (spec › Prebuilt shims). */
export const SHIMS_DIR = fileURLToPath(new URL('../assets/rn-shims/', import.meta.url));

/** The runtime site (runtime.html, runtime.js, sw.js, __tapframe/…), served on the runtime origin. */
export const RUNTIME_DIR = fileURLToPath(new URL('../assets/runtime/', import.meta.url));

/** The playground page and player.js, served by `tapframe preview`. */
export const PLAYGROUND_DIR = fileURLToPath(new URL('../assets/playground/', import.meta.url));
