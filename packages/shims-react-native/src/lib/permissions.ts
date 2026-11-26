// Expo permission responses: every permission is granted in a demo.
import { asyncFn, syncFn } from './fn.js';

export const PermissionStatus = {
  DENIED: 'denied',
  GRANTED: 'granted',
  UNDETERMINED: 'undetermined',
} as const;

export const grantedResponse = () => ({
  status: PermissionStatus.GRANTED,
  granted: true,
  canAskAgain: true,
  expires: 'never' as const,
});

/** `getXPermissionsAsync` / `requestXPermissionsAsync`. */
export const permissionFn = (module: string, name: string) =>
  asyncFn(module, name, grantedResponse, grantedResponse);

/** `useXPermissions()` → `[response, request, get]`, granted from the first render. */
export function permissionHook(module: string, name: string, kind: string) {
  const request = permissionFn(module, `request${kind}PermissionsAsync`);
  const get = permissionFn(module, `get${kind}PermissionsAsync`);
  const value = () => [grantedResponse(), request, get] as const;
  return syncFn(module, name, value, value);
}
