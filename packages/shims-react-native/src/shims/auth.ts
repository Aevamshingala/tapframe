// `auth` shim → @react-native-google-signin/google-signin and expo-apple-authentication (one file for
// both, spec › Shims). Signing in returns `options.user` (default `{ id: 'demo', name: 'Demo User',
// email: 'demo@example.com' }`) at once, with demo tokens and no dialog, so there is no cancel.
// Google Sign-In's response has both the v13+ shape (`{ type: 'success', data }`) and the older one
// (user fields at the top), so apps on either version read it. Apple's credential carries the name
// and email only when their scopes are requested, as on a real first sign-in.
import { shimOptions } from '@tapframe/bridge-client';
import { createElement } from 'react';
import { Pressable, Text } from 'react-native';
import { asyncFn, isObject, str, syncFn } from '../lib/fn.js';

const MODULE = '@react-native-google-signin/google-signin';
const APPLE = 'expo-apple-authentication';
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

// expo-apple-authentication

/** A TypeScript numeric enum: names → values and values → names. */
function numericEnum<T extends Record<string, number>>(values: T): T & Record<number, string> {
  const out: Record<string | number, string | number> = { ...values };
  for (const [name, value] of Object.entries(values)) out[value] = name;
  return out as T & Record<number, string>;
}

export const AppleAuthenticationScope = numericEnum({ FULL_NAME: 0, EMAIL: 1 } as const);
export const AppleAuthenticationOperation = numericEnum({
  IMPLICIT: 0,
  LOGIN: 1,
  REFRESH: 2,
  LOGOUT: 3,
} as const);
export const AppleAuthenticationCredentialState = numericEnum({
  REVOKED: 0,
  AUTHORIZED: 1,
  NOT_FOUND: 2,
  TRANSFERRED: 3,
} as const);
export const AppleAuthenticationUserDetectionStatus = numericEnum({
  UNSUPPORTED: 0,
  UNKNOWN: 1,
  LIKELY_REAL: 2,
} as const);
export const AppleAuthenticationButtonType = numericEnum({
  SIGN_IN: 0,
  CONTINUE: 1,
  SIGN_UP: 2,
} as const);
export const AppleAuthenticationButtonStyle = numericEnum({
  WHITE: 0,
  WHITE_OUTLINE: 1,
  BLACK: 2,
} as const);

type FullName = {
  namePrefix: string | null;
  givenName: string | null;
  middleName: string | null;
  familyName: string | null;
  nameSuffix: string | null;
  nickname: string | null;
};

function appleCredential(options: unknown) {
  const o = isObject(options) ? options : {};
  const scopes: unknown[] = Array.isArray(o.requestedScopes) ? o.requestedScopes : [];
  const { user } = demoUser();
  const fullName: FullName = {
    namePrefix: null,
    givenName: user.givenName,
    middleName: null,
    familyName: user.familyName,
    nameSuffix: null,
    nickname: null,
  };
  return {
    user: user.id,
    state: typeof o.state === 'string' ? o.state : null,
    fullName: scopes.includes(AppleAuthenticationScope.FULL_NAME) ? fullName : null,
    email: scopes.includes(AppleAuthenticationScope.EMAIL) ? user.email : null,
    realUserStatus: AppleAuthenticationUserDetectionStatus.LIKELY_REAL as number,
    identityToken: 'tapframe-demo-id-token',
    authorizationCode: 'tapframe-demo-authorization-code',
  };
}

const credentialFn = (name: string) =>
  asyncFn(APPLE, name, appleCredential, () => appleCredential(undefined));

export const isAvailableAsync = asyncFn(
  APPLE,
  'isAvailableAsync',
  () => true,
  () => true,
);
export const signInAsync = credentialFn('signInAsync');
export const refreshAsync = credentialFn('refreshAsync');
export const signOutAsync = credentialFn('signOutAsync');
export const getCredentialStateAsync = asyncFn(
  APPLE,
  'getCredentialStateAsync',
  () => AppleAuthenticationCredentialState.AUTHORIZED as number,
  () => AppleAuthenticationCredentialState.AUTHORIZED as number,
);

/** The name's parts in order (`Demo User`); `short` gives the nickname, else the given name. */
export const formatFullName = syncFn(
  APPLE,
  'formatFullName',
  (fullName: Partial<FullName>, formatStyle?: string) => {
    const n: Record<string, unknown> = isObject(fullName) ? fullName : {};
    const part = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
    if (formatStyle === 'short') return part(n.nickname) ?? part(n.givenName) ?? '';
    return [n.namePrefix, n.givenName, n.middleName, n.familyName, n.nameSuffix]
      .map(part)
      .filter(Boolean)
      .join(' ');
  },
  () => '',
);

/** Credentials are never revoked in a demo. */
export const addRevokeListener = syncFn(
  APPLE,
  'addRevokeListener',
  () => ({ remove() {} }),
  () => ({ remove() {} }),
);

type AppleButtonProps = {
  onPress?: () => void;
  buttonType?: number;
  buttonStyle?: number;
  cornerRadius?: number;
  style?: unknown;
  testID?: string;
};

const APPLE_LABELS = ['Sign in with Apple', 'Continue with Apple', 'Sign up with Apple'];
const APPLE_LOOKS: { bg: string; fg: string; border?: string }[] = [
  { bg: '#ffffff', fg: '#000000' }, // WHITE
  { bg: '#ffffff', fg: '#000000', border: '#000000' }, // WHITE_OUTLINE
  { bg: '#000000', fg: '#ffffff' }, // BLACK
];
const APPLE_BUTTON = {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 30,
  paddingHorizontal: 16,
  paddingVertical: 8,
};

/**
 * A styled "Sign in with Apple" button (text only, no Apple artwork). As with the native button,
 * `style` can't change its colours or corner radius; `buttonStyle` and `cornerRadius` do.
 */
export function AppleAuthenticationButton(props: AppleButtonProps) {
  const p = isObject(props) ? props : {};
  const label =
    APPLE_LABELS[typeof p.buttonType === 'number' ? p.buttonType : 0] ?? APPLE_LABELS[0];
  const look =
    APPLE_LOOKS[typeof p.buttonStyle === 'number' ? p.buttonStyle : 2] ?? APPLE_LOOKS[2]!;
  return createElement(
    Pressable,
    {
      accessibilityRole: 'button',
      accessibilityLabel: label,
      testID: typeof p.testID === 'string' ? p.testID : undefined,
      onPress: typeof p.onPress === 'function' ? p.onPress : undefined,
      style: [
        APPLE_BUTTON,
        p.style,
        {
          backgroundColor: look.bg,
          borderRadius: typeof p.cornerRadius === 'number' ? p.cornerRadius : 6,
          borderWidth: look.border ? 1 : 0,
          borderColor: look.border ?? look.bg,
        },
      ],
    },
    createElement(Text, { style: { color: look.fg, fontSize: 16, fontWeight: '600' } }, label),
  );
}
