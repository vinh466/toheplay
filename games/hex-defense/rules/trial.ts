// What a tower is worth at a cell: how many of a crowd, of those with armour, and of the large ones it is good for. The
// number is played and not computed. A line of enemies walks past the cell by the game's own rules, once with the tower
// and once without, beside those that stand near; what they lose more, divided by the health of one, is the number. So a
// bend of the road, armour, and what frost does for its neighbours all count, and no number of a tower is written twice.
// It says what a tower does here, not which one is best for a whole game.
import { type FormId, formOf, statsOf } from '../content/forms.ts';
import { ENEMIES, lightOf, rangeOf, type Shooter, type TowerKind } from '../content/units.ts';
import { type Film, filmOf } from './film.ts';
import { healthOf, type State, towerAt } from './game.ts';
import { type Hex, lengthSquared, UNIT } from './hex.ts';
import type { Level } from './level.ts';
import { type Stand, type Stretch, tableOf, WATCHED, waysOf } from './table.ts';
import { LINES, type Line, type Worth, waveAhead } from './worth.ts';

/** Towers this near have a part in what one is worth, in cells. */
const NEIGHBOURS = 4;
/** How far off a tower may have a part in it: one that lights has, as soon as its light may fall on that road. */
const partFrom = (tower: Stand): number => {
  const light = lightOf(statsOf(tower));
  return Math.max(NEIGHBOURS * UNIT, light > 0 ? WATCHED + light : 0);
};
/** No line takes so long; it only stops what could never end. */
const MOST_STEPS = 6000;
/** For how many steps what these shoot goes on working in those who have left their reach. */
const lingering = (towers: readonly Stand[]): number =>
  Math.max(0, ...towers.map((tower) => (statsOf(tower) as Partial<Shooter>).poison?.lasts ?? 0));

/**
 * What a line loses on its way past these towers. Who falls stands up again at once, as somebody else: a blow counts for
 * what it took, and poison is gone with the one it was in.
 */
function lost(
  level: Level,
  wave: number,
  towers: readonly Stand[],
  ways: readonly Stretch[],
  line: Line,
  health: number,
): number {
  if (towers.length === 0) return 0;
  const table = tableOf(level, wave, towers, ways, line, health);
  const healths = new Map<number, number>();
  let sum = 0;
  for (let i = 0; i < MOST_STEPS && !table.isOver; i++) {
    const { walked } = table.next();
    for (const foe of walked) {
      sum += (healths.get(foe.id) ?? health) - Math.max(0, foe.health);
      if (foe.health <= 0) {
        foe.health = health;
        delete foe.poison;
      }
      healths.set(foe.id, foe.health);
    }
    table.keep(walked);
  }
  return sum;
}

export interface Trials {
  /**
   * How many a tower of this kind and level (from 0), or of this last form, would be good for at a cell, in place of
   * whatever stands there. It aims as what stands there does.
   */
  worthOf(state: State, hex: Hex, kind: TowerKind, towerLevel: number, form?: FormId): Worth;
  /** What the tower that stands there would do with this last form: the same film until one asks for another. */
  filmOf(state: State, hex: Hex, form: FormId): Film | undefined;
}

/** Keeps each answer until the wave or a neighbour is another. */
export function createTrials(level: Level): Trials {
  const kept = new Map<string, number>();
  let keptFor = 0;
  let shown: { readonly of: string; readonly film: Film | undefined } | undefined;
  return {
    filmOf(state, hex, form) {
      const tower = towerAt(state, hex);
      if (!tower) return undefined;
      const wave = waveAhead(level, state);
      const { kind, level: towerLevel, aim } = tower;
      const stand: Stand = { q: hex.q, r: hex.r, kind, level: towerLevel, player: 0, form, ...(aim && { aim }) };
      const of = JSON.stringify([wave, stand, state.grade]);
      if (shown?.of !== of) shown = { of, film: filmOf(level, wave, stand, state.grade) };
      return shown.film;
    },
    worthOf(state, hex, kind, towerLevel, form) {
      const wave = waveAhead(level, state);
      if (wave !== keptFor) kept.clear();
      keptFor = wave;
      const others: Stand[] = state.towers
        .filter(
          (tower) =>
            (tower.q !== hex.q || tower.r !== hex.r) &&
            lengthSquared(tower.q - hex.q, tower.r - hex.r) * UNIT * UNIT <= partFrom(tower) * partFrom(tower),
        )
        .map(({ spent: _spent, cooldown: _cooldown, ...stand }) => stand);
      const aim = towerAt(state, hex)?.aim;
      const mine: Stand = {
        q: hex.q,
        r: hex.r,
        kind,
        level: towerLevel,
        player: 0,
        ...(form && { form }),
        ...(aim && { aim }),
      };
      const range = rangeOf(statsOf(mine));
      // A form may reach farther than any tower without one, or its shot may fly on.
      const ways = waysOf(level, hex, range, Math.max(WATCHED, range, (form && formOf(form).line) ?? 0));
      // With and without this tower they are watched to the same place, or its neighbours' work would be told as its own.
      const lingers = lingering([...others, mine]);
      const past = (towers: readonly Stand[], line: Line, on: readonly Stretch[], health: number) => {
        const key = JSON.stringify([line, on, towers, health]);
        const known = kept.get(key);
        if (known !== undefined) return known;
        const loss = lost(level, wave, towers, on, line, health);
        kept.set(key, loss);
        return loss;
      };
      const count = (line: Line) => {
        if (!ways) return 0;
        const { enemy } = LINES[line];
        const health = healthOf(level, wave, enemy, state.grade);
        const watched = ways.map((way) => ({ ...way, to: way.to + lingers * ENEMIES[enemy].speed }));
        // Where a gate has several roads nobody knows which one the first of a line takes: each as often as another.
        const gains = ways.map((_, i) => {
          const on = [...watched.slice(i), ...watched.slice(0, i)];
          return past([...others, mine], line, on, health) - past(others, line, on, health);
        });
        return (
          Math.max(
            0,
            gains.reduce((sum, gain) => sum + gain, 0),
          ) /
          ways.length /
          health
        );
      };
      return { crowd: count('crowd'), armour: count('armour'), large: count('large') };
    },
  };
}
