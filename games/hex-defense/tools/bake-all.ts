// `pnpm bake`: writes the models' files and says how large they are.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { EnemyKind } from '../content/units.ts';
import { BAKED, bake } from './bake.ts';
import { bakeMonster, monsterFile } from './bake-monsters.ts';
import { MONSTERS } from './monsters.ts';

function write(path: string, file: Uint8Array): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, file);
  const size = (bytes: number) => `${(bytes / 1000).toFixed(0)} kB`;
  return `${size(file.length)}, ${size(gzipSync(file).length)} packed`;
}

const { file, triangles } = await bake();
const all = Object.values(triangles);
const sum = (which: 0 | 1 | 2) => all.reduce((total, each) => total + each[which], 0);
console.log(`${all.length} pieces: ${sum(0)} triangles in the pack, ${sum(1)} near, ${sum(2)} far`);
console.log(write(BAKED, file));

for (const kind of Object.keys(MONSTERS) as EnemyKind[]) {
  const { file, triangles, bones, off } = await bakeMonster(kind);
  const [pack, near, far] = triangles;
  console.log(`${kind}: ${pack} triangles in the pack, ${near} near, ${far} far; ${bones[1]} of ${bones[0]} bones`);
  console.log(`  ${write(monsterFile(kind), file)}; at most ${off.toFixed(3)} of its size from the pack's own moves`);
}
