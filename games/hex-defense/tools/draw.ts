// Draws every sketch again and writes its cells beside it: node tools/draw.ts. A sketch is the `draft` of a level's
// file, or of a land that is no level yet (test/sketches/). If any has a fault, all are reported and nothing is written.
// `pnpm --filter @toheplay/game-hex-defense draw` seals the levels and formats the files after it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { type Hex, toOffset } from '../rules/hex.ts';
import { drawSketch } from '../sketch/draw.ts';

const drawings = ['../content/levels/', '../test/sketches/'].flatMap((folder) => {
  const path = fileURLToPath(new URL(folder, import.meta.url));
  const names = readdirSync(path).filter((name) => name.endsWith('.json'));
  return names.flatMap((name) => {
    const file = JSON.parse(readFileSync(path + name, 'utf8')) as { draft?: unknown; play?: Record<string, unknown> };
    return file.draft === undefined ? [] : [{ name, path: path + name, file, ...drawSketch(file.draft) }];
  });
});
const place = (at: Hex) => `column ${toOffset(at).join(', row ')}`;
for (const { name, faults = [] } of drawings) {
  for (const fault of faults) {
    const where = fault.code === 'field' ? fault.path : place(fault.at);
    console.error(`${name}: ${fault.code} at ${where}${'from' in fault ? `, coming from ${place(fault.from)}` : ''}`);
    process.exitCode = 1;
  }
}
for (const { name, path, file, drawn } of process.exitCode ? [] : drawings) {
  if (!drawn) continue;
  const { spots: _spots, roads: _roads, ...map } = drawn;
  // What the tool makes comes first; a slope or a river that is gone goes from the file too.
  const { land: _land, gates: _gates, heights: _heights, slopes: _slopes, rivers: _rivers, ...rest } = file.play ?? {};
  const play = { ...map, ...rest };
  if (isDeepStrictEqual(play, file.play)) {
    console.log(`${name}: unchanged`);
    continue;
  }
  // On one line: the formatter breaks it as it breaks the others.
  writeFileSync(path, `${JSON.stringify({ ...file, play })}\n`);
  // As it lies: every other row half a cell to the right.
  console.log(`${name}:\n${map.land.map((line, row) => (row % 2 ? ' ' : '') + [...line].join(' ')).join('\n')}`);
}
