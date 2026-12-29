// Draws every sketch again and writes its cells beside it: node tools/draw.ts. A sketch is the `draft` of a level's
// file, or of a land that is no level yet (test/sketches/). A sketch with a fault keeps its old cells, and is reported.
// `pnpm --filter @toheplay/game-hex-defense draw` seals the levels and formats the files after it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { toOffset } from '../rules/hex.ts';
import { drawSketch } from '../sketch/draw.ts';

for (const folder of ['../content/levels/', '../test/sketches/']) {
  const path = fileURLToPath(new URL(folder, import.meta.url));
  for (const name of readdirSync(path)) {
    const file = JSON.parse(readFileSync(path + name, 'utf8')) as { draft?: unknown; play?: Record<string, unknown> };
    if (file.draft === undefined) continue;
    const { drawn, faults } = drawSketch(file.draft);
    if (faults) {
      for (const fault of faults) {
        const where = fault.code === 'field' ? fault.path : `column ${toOffset(fault.at).join(', row ')}`;
        console.error(`${name}: ${fault.code} at ${where}`);
      }
      process.exitCode = 1;
      continue;
    }
    const { land, gates } = drawn;
    if (isDeepStrictEqual({ land, gates }, { land: file.play?.land, gates: file.play?.gates })) {
      console.log(`${name}: unchanged`);
      continue;
    }
    // On one line: the formatter breaks it as it breaks the others.
    writeFileSync(path + name, `${JSON.stringify({ ...file, play: { ...file.play, land, gates } })}\n`);
    // As it lies: every other row half a cell to the right.
    console.log(`${name}:\n${land.map((line, row) => (row % 2 ? ' ' : '') + [...line].join(' ')).join('\n')}`);
  }
}
