// What a new enemy or tower still lacks when it compiles. Each line says what is missing and where it goes. What the
// types ask for by themselves is not here; what the page must say of an enemy is in foes.test.ts.
import { existsSync, readFileSync } from 'node:fs';
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { ENEMY_LOOKS, TOWER_LOOKS } from '../client/scene/looks.ts';
import { copyFor } from '../client/ui/copy.ts';
import { ENEMIES, type EnemyKind, isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { calledBy } from '../rules/deeds.ts';

const PAGE = 'docs/product/games/hex-defense.md';
const page = readFileSync(new URL(`../../../${PAGE}`, import.meta.url), 'utf8');
const ENEMY_KINDS = Object.keys(ENEMIES) as EnemyKind[];
const TOWER_KINDS = Object.keys(TOWERS) as TowerKind[];
const SHOOTERS = TOWER_KINDS.filter(isShooterKind);

/** A colour as who sees all colours has it, and as those do who see no green or no red (Machado and others, 2009). */
const EYES = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
] as const;
const times = (m: readonly number[], v: readonly number[]) =>
  [0, 3, 6].map((row) => v.reduce((sum, value, i) => sum + value * (m[row + i] as number), 0));
/** In OKLab, where equal steps look equally far. */
function seenBy(eye: readonly number[], colour: Color): number[] {
  const rgb = times(eye, colour.toArray()).map((value) => Math.min(1, Math.max(0, value)));
  const cones = times(
    [
      0.4122214708, 0.5363325363, 0.0514459929, 0.2119034982, 0.6806995451, 0.1073969566, 0.0883024619, 0.2817188376,
      0.6299787005,
    ],
    rgb,
  ).map(Math.cbrt);
  return times(
    [
      0.2104542553, 0.793617785, -0.0040720468, 1.9779984951, -2.428592205, 0.4505937099, 0.0259040371, 0.7827717662,
      -0.808675766,
    ],
    cones,
  );
}
/** How far apart two colours are for the eye that tells them least, of 100. */
const apart = (one: Color, other: Color): number =>
  Math.min(
    ...EYES.map((eye) => {
      const [a, b] = [seenBy(eye, one), seenBy(eye, other)];
      return 100 * Math.hypot(...a.map((value, i) => value - (b[i] as number)));
    }),
  );
const pairs = <T>(list: readonly T[]) =>
  list.flatMap((one, i) => list.slice(i + 1).map((other) => [one, other] as const));

describe('an enemy', () => {
  it('has a model of its own, but for one that another calls', () => {
    const fileOf = (kind: EnemyKind) => ENEMY_LOOKS[kind].file.href;
    const missing = ENEMY_KINDS.filter((kind) => !existsSync(ENEMY_LOOKS[kind].file)).map(
      (kind) =>
        `${kind}: no ${ENEMY_LOOKS[kind].file.pathname.split('/').at(-1)}; a row in tools/monsters.ts, then bake`,
    );
    const alike = pairs(ENEMY_KINDS)
      .filter(([one, other]) => fileOf(one) === fileOf(other))
      .filter(([one, other]) => calledBy(one)?.kind !== other && calledBy(other)?.kind !== one)
      .map(([one, other]) => `${one} and ${other} wear the same model (client/scene/enemies/)`);
    expect([...missing, ...alike]).toEqual([]);
  });
});

describe('a tower', () => {
  it('is on the page, by the name it has in the game', () => {
    const missing = TOWER_KINDS.map((kind) => `| **${copyFor('vi').towers[kind]}** (`)
      .filter((row) => !page.split('\n').some((line) => line.startsWith(row) && line.includes('| MVP')))
      .map((row) => `${PAGE}, Towers: no row that begins with "${row}" and is MVP`);
    expect(missing).toEqual([]);
  });

  it('has its part of a chart, and no eye takes it for another’s', () => {
    const close = ([0, 1] as const).flatMap((plate) =>
      pairs(SHOOTERS).flatMap(([one, other]) => {
        const far = apart(new Color(TOWER_LOOKS[one].chart[plate]), new Color(TOWER_LOOKS[other].chart[plate]));
        return far < 8 ? [`${one} and ${other}, ${plate ? 'dark' : 'light'}: ${far.toFixed(1)} of at least 8`] : [];
      }),
    );
    expect(close, 'chart in client/scene/towers/').toEqual([]);
  });
});
