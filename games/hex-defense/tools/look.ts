// `look <kind>`: an enemy between two that are known, or a tower at each of its levels, by day and by night, as the game
// draws them. No level needs to have the kind yet. The pictures go to .dev/shots/ of the repository.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ENEMIES, type EnemyKind, TOWERS, type TowerKind } from '../content/units.ts';
import { painter } from './painter.ts';
import type { Moment } from './pictures-page.ts';

const kind = process.argv[2] ?? '';
const isEnemy = Object.hasOwn(ENEMIES, kind);
if (!isEnemy && !Object.hasOwn(TOWERS, kind)) {
  console.error(`usage: look <kind>, one of ${[...Object.keys(ENEMIES), ...Object.keys(TOWERS)].join(', ')}`);
  process.exit(1);
}

/** Where two roads meet on this land, and how far along the first of them that is. */
const PLACE = { level: 'nga-ba', wave: 1, x: 14.2, z: 20 } as const;
const FAR = 11_500;

/** They set out so that all are at the place at the same time. */
function crowd(kinds: readonly EnemyKind[]): Pick<Moment, 'walk' | 'comes'> {
  const long = (one: EnemyKind) => Math.round(FAR / ENEMIES[one].speed);
  const walk = Math.max(...kinds.map(long));
  const groups = kinds.map((enemy, i) => ({
    ...{ enemy, count: 2, gate: 0, gap: Math.round(900 / ENEMIES[enemy].speed) },
    after: walk - long(enemy) + Math.round(((i - 1) * 2000) / ENEMIES[enemy].speed) + 200,
  }));
  return { walk: walk + 200, comes: { groups, health: 100, reward: 0 } };
}

const picture: Omit<Moment, 'hour'> = {
  ...PLACE,
  ...(isEnemy
    ? { ...crowd(['walker', kind as EnemyKind, 'brute']), fire: 1, towers: [], cell: 190 }
    : {
        ...{ ...crowd(['walker', 'walker', 'walker']), fire: 40, cell: 215, x: 14.7, z: 18.9 },
        towers: ([1, 3, 4] as const).map((q, i) => [q, 12, kind as TowerKind, i + 1] as const),
      }),
  ...{ width: 900, height: 640, isExact: true },
};

const folder = fileURLToPath(new URL('../../../.dev/shots/', import.meta.url));
mkdirSync(folder, { recursive: true });
const { paint, close } = await painter();
try {
  for (const hour of ['day', 'night'] as const) {
    writeFileSync(`${folder}look-${kind}-${hour}.png`, await paint({ ...picture, hour }));
    console.log(`${folder}look-${kind}-${hour}.png`);
  }
} finally {
  await close();
}
