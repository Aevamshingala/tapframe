// `auth` shim → @react-native-google-signin/google-signin: sign-in returns `options.user` (default
// `{ id: 'demo', name: 'Demo User', email: 'demo@example.com' }`) at once. The response has both the
// v13+ shape (`{ type: 'success', data }`) and the older one (user fields at the top), so apps on
// either version read it. expo-apple-authentication is a later milestone (spec › Milestone 3).
import { shimOptions } from '@tapframe/bridge-client';
import { createElement } from 'react';
import { Pressable, Text } from 'react-native';
import { asyncFn, isObject, str, syncFn } from '../lib/fn.js';

const MODULE = '@react-native-google-signin/google-signin';
const DEFAULT_USER = { id: 'demo', name: 'Demo User', email: 'demo@example.com' };

export const statusCodes = {
  SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
  IN_PROGRESS: 'IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  SIGN_IN_REQUIRED: 'SIGN_IN_REQUIRED',
} as const;

function demoUser() {
  const u = shimOptions('auth').user;
  const o = isObject(u) ? u : {};
  const name = str(o.name, DEFAULT_USER.name);
  const [givenName = null, ...rest] = name.split(' ');
  return {
    user: {
      id: str(o.id, DEFAULT_USER.id),
      name,
      email: str(o.email, DEFAULT_USER.email),
      photo: typeof o.photo === 'string' ? o.photo : null,
      givenName,
      familyName: rest.length > 0 ? rest.join(' ') : null,
    },
    scopes: [] as string[],
    idToken: 'tapframe-demo-id-token',
    serverAuthCode: null,
  };
}

type User = ReturnType<typeof demoUser>;

let current: User | null = null;

const success = (user: User) => ({ type: 'success' as const, data: user, ...user });
const noSavedCredential = () => ({ type: 'noSavedCredentialFound' as const, data: null });

export const GoogleSignin = {
  configure: syncFn(
    MODULE,
    'configure',
    () => undefined,
    () => undefined,
  ),
  hasPlayServices: asyncFn(
    MODULE,
    'hasPlayServices',
    () => true,
    () => true,
  ),
  signIn: asyncFn(
    MODULE,
    'signIn',
    () => success((current = demoUser())),
    () => success(demoUser()),
  ),
  signInSilently: asyncFn(
    MODULE,
    'signInSilently',
    () => (current ? success(current) : noSavedCredential()),
    noSavedCredential,
  ),
  signOut: asyncFn(
    MODULE,
    'signOut',
    () => ((current = null), null),
    () => null,
  ),
  revokeAccess: asyncFn(
    MODULE,
    'revokeAccess',
    () => ((current = null), null),
    () => null,
  ),
  /** Synchronous since v13; `await` on it still works for older apps. */
  getCurrentUser: syncFn(
    MODULE,
    'getCurrentUser',
    () => current,
    () => null,
  ),
  hasPreviousSignIn: syncFn(
    MODULE,
    'hasPreviousSignIn',
    () => current !== null,
    () => false,
  ),
  isSignedIn: asyncFn(
    MODULE,
    'isSignedIn',
    () => current !== null,
    () => false,
  ),
  getTokens: asyncFn(
    MODULE,
    'getTokens',
    () => ({ idToken: 'tapframe-demo-id-token', accessToken: 'tapframe-demo-access-token' }),
    () => ({ idToken: '', accessToken: '' }),
  ),
  clearCachedAccessToken: asyncFn(
    MODULE,
    'clearCachedAccessToken',
    () => null,
    () => null,
  ),
};

export const isSuccessResponse = (r: unknown): boolean => isObject(r) && r.type === 'success';
export const isNoSavedCredentialFoundResponse = (r: unknown): boolean =>
  isObject(r) && r.type === 'noSavedCredentialFound';
export const isCancelledResponse = (r: unknown): boolean => isObject(r) && r.type === 'cancelled';
export const isErrorWithCode = (e: unknown): boolean => isObject(e) && typeof e.code === 'string';

type ButtonProps = { onPress?: () => void; disabled?: boolean; style?: unknown };

const BUTTON = {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  height: 40,
  paddingHorizontal: 16,
  borderRadius: 4,
  borderWidth: 1,
  borderColor: '#dadce0',
  backgroundColor: '#ffffff',
};

/** A plain "Sign in with Google" button; no Google artwork. */
export function GoogleSigninButton(props: ButtonProps) {
  const p = isObject(props) ? props : {};
  return createElement(
    Pressable,
    {
      accessibilityRole: 'button',
      onPress: p.onPress,
      disabled: p.disabled,
      style: [BUTTON, p.disabled ? { opacity: 0.5 } : null, p.style],
    },
    createElement(Text, { style: { color: '#3c4043', fontSize: 14 } }, 'Sign in with Google'),
  );
}
GoogleSigninButton.Size = { Icon: 2, Standard: 0, Wide: 1 } as const;
GoogleSigninButton.Color = { Dark: 'dark', Light: 'light' } as const;
