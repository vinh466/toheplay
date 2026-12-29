// `pnpm bake`: writes the models' file and says how large it is.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { BAKED, bake } from './bake.ts';

const { file, triangles } = await bake();
mkdirSync(dirname(BAKED), { recursive: true });
writeFileSync(BAKED, file);
const all = Object.values(triangles);
const sum = (which: 0 | 1 | 2) => all.reduce((total, each) => total + each[which], 0);
const size = (bytes: number) => `${(bytes / 1000).toFixed(0)} kB`;
console.log(`${all.length} pieces: ${sum(0)} triangles in the pack, ${sum(1)} near, ${sum(2)} far`);
console.log(`${size(file.length)}, ${size(gzipSync(file).length)} packed`);
