// `tapframe record` (M3.2): the project's own Expo dev server for web. `--localhost` makes Metro
// listen on 127.0.0.1 only; `BROWSER=none` stops `--web` opening a browser on the dev server's
// own URL (the developer opens the recording proxy instead). Watch mode and HMR stay on (no CI=1).
import type { DevServerCommand } from '@tapframe/core';

export const DEV_SERVER_ENV: Readonly<Record<string, string>> = { BROWSER: 'none' };

export function devServerCommand(port: number): DevServerCommand {
  return {
    command: 'npx',
    args: ['expo', 'start', '--web', '--localhost', '--port', String(port)],
    env: { ...DEV_SERVER_ENV },
  };
}
