// Makes a level of a land that waits in test/sketches/: node tools/island.ts <land> --season autumn --hours night
//
//   --season   green, early-autumn, harvest, autumn, late-autumn or snow
//   --hours    day, dusk or night, from the first wave on; 'dusk,night:3' changes to night with the fourth wave
//
// It plays at once: the land as it is drawn, its name from the game's page, the waves and the strength of the bench
// (test/bench.ts), the towers of the level before it, and lamps where it has a night. It stands at its place in the campaign. What is left to do is
// what makes it a level of its own: its waves (docs/guides/recipes/a-new-island.md).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { LEVELS } from '../content/levels.ts';
import { HOURS, type Look, RULES, SEASONS } from '../rules/level.ts';
import { tries } from '../test/bench.ts';
import { textOf } from '../test/lands.ts';
import { listOf, readOrder } from './list.ts';
import { tidy } from './tidy.ts';

const pathOf = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const fail = (why: string): never => {
  console.error(`island: ${why}`);
  process.exit(1);
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { season: { type: 'string', default: '' }, hours: { type: 'string', default: '' } },
});
const waiting = tries().filter(({ id }) => existsSync(pathOf(`test/sketches/${id}.json`)) && textOf(id));
const [land = ''] = positionals;
if (!land) {
  console.log(
    'island: these lands wait, each at its place in the campaign (docs/product/games/hex-defense.md, Levels):',
  );
  for (const { id, place } of waiting) console.log(`  ${place} ${id}: ${textOf(id)?.name.vi}`);
  process.exit();
}
const one =
  waiting.find(({ id }) => id === land) ??
  fail(`no land "${land}" waits; these do: ${waiting.map(({ id }) => id).join(', ')}`);
const season = SEASONS.find((each) => each === values.season) ?? fail(`--season is one of ${SEASONS.join(', ')}`);
const hours: Look['hours'] = values.hours.split(',').map((each) => {
  const [name, from = '0'] = each.split(':');
  const hour = HOURS.find((every) => every === name) ?? fail(`--hours has day, dusk or night, such as "dusk,night:3"`);
  return { from: Number(from), hour };
});

const sketch = pathOf(`test/sketches/${land}.json`);
const { draft, play } = JSON.parse(readFileSync(sketch, 'utf8'));
const record = JSON.parse(readFileSync(pathOf('test/balance.json'), 'utf8'));
const { strength } = record.levels.find(({ id }: { id: string }) => id === land);
const order = readOrder(readFileSync(pathOf('content/order.json'), 'utf8'));
const placeOf = (id: string) => tries().find((each) => each.id === id)?.place ?? '';
const at = order.filter((id) => placeOf(id) < one.place).length;
// What one may build and choose stays from level to level.
const before = LEVELS[at - 1];
const open = before?.towers ?? one.level.towers;
// By night one must be able to build a light.
const isDark = hours.some(({ hour }) => hour === 'night');
const towers = isDark && !open.includes('lamp') ? [...open, 'lamp'] : open;
const level = {
  ...{ format: 'thu-thanh/level', version: 1, rules: RULES, id: land, hash: '', text: textOf(land) },
  play: {
    ...play,
    waves: one.level.waves,
    strength,
    gold: one.level.gold,
    lives: one.level.lives,
    towers,
    look: { season, hours },
    ...(before?.options && { options: before.options }),
  },
  draft: { ...draft, wish: one.wish },
};
const file = pathOf(`content/levels/${land}.json`);
writeFileSync(file, tidy(`content/levels/${land}.json`, JSON.stringify(level)));
const { status } = spawnSync(process.execPath, [pathOf('tools/seal.ts')], { stdio: ['ignore', 'ignore', 'inherit'] });
if (status !== 0) {
  rmSync(file);
  fail('the level does not read, see above; nothing was changed');
}
const longer = order.toSpliced(at, 0, land);
writeFileSync(pathOf('content/order.json'), tidy('content/order.json', JSON.stringify(longer)));
writeFileSync(pathOf('content/files.ts'), listOf(longer));
rmSync(sketch);
console.log(
  `island: ${one.place} ${land} is a level, number ${at + 1} of ${longer.length}: content/levels/${land}.json`,
);
console.log(
  `island: an ordinary player should win ${one.wish} of 100 games. It was measured by day and with three towers,`,
);
console.log('island: so now: the waves, then the lab. The steps: docs/guides/recipes/a-new-island.md');
