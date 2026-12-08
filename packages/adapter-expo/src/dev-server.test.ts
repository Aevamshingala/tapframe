import { describe, expect, it } from 'vitest';
import { devServerCommand } from './dev-server.js';
import { expoAdapter } from './index.js';

describe('devServerCommand (tapframe record)', () => {
  it('runs the project’s Expo CLI for web on 127.0.0.1 at the given port, without opening a browser', () => {
    expect(devServerCommand(19123)).toEqual({
      command: 'npx',
      args: ['expo', 'start', '--web', '--localhost', '--port', '19123'],
      env: { BROWSER: 'none' },
    });
    expect(expoAdapter.devServer?.('/app', { port: 1 })).toEqual(devServerCommand(1));
  });
});
