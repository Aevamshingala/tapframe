// `share` shim → expo-sharing: opens the player's share sheet (`share.open`) and resolves once the
// visitor shares or dismisses it, as `shareAsync` does.
import { request } from '@tapframe/bridge-client';
import { asyncFn, isObject, str } from '../lib/fn.js';

const MODULE = 'expo-sharing';

export const isAvailableAsync = asyncFn(
  MODULE,
  'isAvailableAsync',
  () => true,
  () => true,
);

export const shareAsync = asyncFn(
  MODULE,
  'shareAsync',
  async (url: string, options?: { dialogTitle?: string }) => {
    const title = isObject(options) ? str(options.dialogTitle) : '';
    await request('share.open', { url: str(url), ...(title ? { title } : {}) });
  },
  () => undefined,
);
