// `biometrics` shim → expo-local-authentication: hardware present and enrolled; `authenticateAsync`
// shows the player's prompt (`biometric.prompt`) and resolves per its reply.
import { platformLook, request } from '@tapframe/bridge-client';
import { asyncFn, isObject, str } from '../lib/fn.js';

const MODULE = 'expo-local-authentication';

export const AuthenticationType = { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 } as const;
export const SecurityLevel = {
  NONE: 0,
  SECRET: 1,
  BIOMETRIC_WEAK: 2,
  BIOMETRIC_STRONG: 3,
} as const;

export const hasHardwareAsync = asyncFn(
  MODULE,
  'hasHardwareAsync',
  () => true,
  () => true,
);
export const isEnrolledAsync = asyncFn(
  MODULE,
  'isEnrolledAsync',
  () => true,
  () => true,
);

/** Face ID with the iOS look, a fingerprint reader with the Android look. */
export const supportedAuthenticationTypesAsync = asyncFn(
  MODULE,
  'supportedAuthenticationTypesAsync',
  () => [
    platformLook() === 'ios'
      ? AuthenticationType.FACIAL_RECOGNITION
      : AuthenticationType.FINGERPRINT,
  ],
  () => [AuthenticationType.FINGERPRINT],
);

export const getEnrolledLevelAsync = asyncFn(
  MODULE,
  'getEnrolledLevelAsync',
  () => SecurityLevel.BIOMETRIC_STRONG,
  () => SecurityLevel.BIOMETRIC_STRONG,
);

type Result = { success: true } | { success: false; error: string };

export const authenticateAsync = asyncFn(
  MODULE,
  'authenticateAsync',
  async (options?: { promptMessage?: string }): Promise<Result> => {
    const reason = (isObject(options) && str(options.promptMessage)) || 'Authenticate';
    const reply = await request('biometric.prompt', { reason });
    return reply.success ? { success: true } : { success: false, error: 'user_cancel' };
  },
  (): Result => ({ success: false, error: 'unknown' }),
);

export const cancelAuthenticate = asyncFn(
  MODULE,
  'cancelAuthenticate',
  () => undefined,
  () => undefined,
);
