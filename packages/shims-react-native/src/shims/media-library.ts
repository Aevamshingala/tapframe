// `media-library` shim → expo-media-library: permissions granted; saving downloads the file in the
// browser and shows a toast (`toast.show`). Files only the filesystem shim holds (`file:///demo/…`)
// aren't reachable from here, so for those only the toast shows.
import { emit } from '@tapframe/bridge-client';
import { asyncFn, str } from '../lib/fn.js';
import { permissionFn, permissionHook } from '../lib/permissions.js';

const MODULE = 'expo-media-library';
const TOAST = 'Saved to Photos';

export { PermissionStatus } from '../lib/permissions.js';

export const MediaType = {
  audio: 'audio',
  photo: 'photo',
  video: 'video',
  unknown: 'unknown',
} as const;

function fileName(uri: string) {
  const last = uri.split(/[?#]/)[0]!.split('/').pop() ?? '';
  if (!last || /^(data|blob):/i.test(uri)) return 'photo.jpg';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** Relative, http(s), data: and blob: URLs can be downloaded; file: and anything else can't. */
const downloadable = (uri: string) =>
  uri !== '' && (!/^[a-z][a-z0-9+.-]*:/i.test(uri) || /^(https?|data|blob):/i.test(uri));

function save(uri: string) {
  if (downloadable(uri)) {
    const a = document.createElement('a');
    a.href = uri;
    a.download = fileName(uri);
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
  }
  emit('toast.show', { text: TOAST });
}

export const saveToLibraryAsync = asyncFn(
  MODULE,
  'saveToLibraryAsync',
  (localUri: string) => void save(str(localUri)),
  () => undefined,
);

export const createAssetAsync = asyncFn(
  MODULE,
  'createAssetAsync',
  (localUri: string) => {
    const uri = str(localUri);
    save(uri);
    const now = Date.now();
    return {
      id: `tapframe-${now}`,
      filename: fileName(uri),
      uri,
      mediaType: MediaType.photo,
      width: 0,
      height: 0,
      creationTime: now,
      modificationTime: now,
      duration: 0,
    };
  },
  () => null,
);

export const requestPermissionsAsync = permissionFn(MODULE, 'requestPermissionsAsync');
export const getPermissionsAsync = permissionFn(MODULE, 'getPermissionsAsync');
export const usePermissions = permissionHook(MODULE, 'usePermissions', '');
