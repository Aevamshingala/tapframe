import { describe, expect, it } from 'vitest';
import { devServerCommand } from './dev-server.js';
import { flutterAdapter } from './index.js';

describe('devServerCommand (tapframe record)', () => {
  it('runs flutter on the web-server device, on 127.0.0.1 at the given port', () => {
    expect(devServerCommand(19123)).toEqual({
      command: 'flutter',
      args: ['run', '-d', 'web-server', '--web-hostname', '127.0.0.1', '--web-port', '19123'],
    });
    expect(flutterAdapter.devServer?.('/app', { port: 1 })).toEqual(devServerCommand(1));
  });
});
