// Light, which counts by night: an enemy in the dark takes only a part of a hit. Which cells are lit is asked here by
// the rules, the picture, the card and the machine players alike, so what looks lit is lit. By day and at dusk all of it
// is. Whole cells: an enemy is on one cell or on the next, never half in the light.
import { LIGHT, lightOf, TOWERS, type TowerKind } from '../content/units.ts';
import { type Hex, hexKey, lengthSquared, UNIT } from './hex.ts';
import type { Hour, Look } from './level.ts';
import type { GameMap, Road } from './map.ts';

/** The hour of a wave: the level says it, whatever the hub's theme. Before the first wave it is wave 0. */
export const hourOf = ({ hours }: Look, wave: number): Hour =>
  hours.findLast(({ from }) => from <= wave)?.hour ?? 'day';
/** Whether the dark counts in a wave. */
export const isNight = (look: Look, wave: number): boolean => hourOf(look, wave) === 'night';

/** The cells that are lit, by `hexKey`; those out at sea too. */
export type Lit = ReadonlySet<string>;

type Standing = Hex & { readonly kind: TowerKind; readonly level: number };

/** The cells whose middle is this close to a cell's middle. */
export function cellsAround({ q, r }: Hex, reach: number): Hex[] {
  const cells: Hex[] = [];
  // A little more than a cell for each row aside: rows are nearer to each other than cells in a row.
  const most = Math.floor((reach * 1.2) / UNIT) + 1;
  for (let down = -most; down <= most; down++)
    for (let right = -most; right <= most; right++)
      if (lengthSquared(right, down) * UNIT * UNIT <= reach * reach) cells.push({ q: q + right, r: r + down });
  return cells;
}

/** Kept by the list of towers. The rules make a new list whenever one is built, raised or sold, and never otherwise. */
const kept = new WeakMap<readonly Standing[], { readonly keep: Hex; readonly lit: Lit }>();

/** What the keep and these towers light by night: each its own cell at least, for all have a lantern. It is reckoned once for each list of towers, not at each step. */
export function litBy({ keep }: Pick<GameMap, 'keep'>, towers: readonly Standing[]): Lit {
  const known = kept.get(towers);
  if (known?.keep === keep) return known.lit;
  const lit = new Set(cellsAround(keep, LIGHT.keep).map(hexKey));
  for (const tower of towers)
    for (const cell of cellsAround(tower, lightOf(TOWERS[tower.kind][tower.level]))) lit.add(hexKey(cell));
  kept.set(towers, { keep, lit });
  return lit;
}

/** The cell of a road one is on after `distance`: it changes half way between two middles. */
export const cellOn = ({ cells }: Road, distance: number): Hex =>
  cells[Math.min(cells.length - 1, Math.floor(distance / UNIT + 0.5))] as Hex;

/** What is left of a hit in the dark: to the nearest whole number, or the small ones would lose far more than others. */
export const inTheDark = (damage: number): number => Math.floor((damage * LIGHT.dark + 50) / 100);
