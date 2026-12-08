// `tapframe record` (M3.2): `flutter run` on the web-server device, which serves the app without
// launching a browser. `--web-hostname 127.0.0.1` keeps it on the loopback address.
import type { DevServerCommand } from '@tapframe/core';

export function devServerCommand(port: number): DevServerCommand {
  return {
    command: 'flutter',
    args: ['run', '-d', 'web-server', '--web-hostname', '127.0.0.1', '--web-port', String(port)],
  };
}
