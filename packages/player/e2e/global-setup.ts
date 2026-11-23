import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { writeFixtures } from './fixtures.js';

export default function globalSetup(): void {
  for (const file of [
    join(import.meta.dirname, '..', 'dist', 'player.js'),
    join(import.meta.dirname, '..', '..', 'runtime', 'dist', 'runtime.html'),
  ]) {
    if (!existsSync(file)) throw new Error(`${file} is missing. Run \`pnpm build\` first.`);
  }
  writeFixtures();
}
