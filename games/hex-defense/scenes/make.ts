// Makes the scenes anew: node games/hex-defense/scenes/make.ts
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOMENTS } from './moments.ts';

const files = Object.entries(MOMENTS).map(([name, make]) => {
  const file = join(import.meta.dirname, `${name}.json`);
  writeFileSync(file, `${JSON.stringify(make())}\n`);
  return file;
});
const biome = join(import.meta.dirname, '../../../node_modules/.bin/biome');
const { status } = spawnSync(biome, ['format', '--write', ...files], { stdio: 'inherit' });
process.exit(status ?? 1);
