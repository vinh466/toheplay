// What a tower is worth at a cell: how many of a crowd, of those with armour, and of the large ones it is good for. The
// number is played and not computed. A line of enemies walks past the cell by the game's own rules, once with the tower
// and once without, beside those that stand near; what they lose more, divided by the health of one, is the number. So a
// bend of the road, armour, and what frost does for its neighbours all count, and no number of a tower is written twice.
// It says what a tower does here, not which one is best for a whole game.
import { ENEMIES, type EnemyKind, lightOf, rangeOf, TOWERS, type TowerKind } from '../content/units.ts';
import { healthOf, newGame, type State, step } from './game.ts';
import { type Hex, hexKey, lengthSquared, UNIT } from './hex.ts';
import type { Level } from './level.ts';
import type { Lit } from './light.ts';
import { type Road, roadPoint } from './map.ts';

/** Who walks past: of which kind, how many, and how far apart. */
export const LINES = {
  crowd: { enemy: 'walker', count: 9, apart: 620 },
  armour: { enemy: 'shell', count: 4, apart: 1100 },
  large: { enemy: 'brute', count: 1, apart: 0 },
} as const satisfies Readonly<Record<string, { enemy: EnemyKind; count: number; apart: number }>>;
export type Line = keyof typeof LINES;
export const LINE_IDS = Object.keys(LINES) as Line[];
export type Worth = Readonly<Record<Line, number>>;

/** Towers this near have a part in what one is worth, in cells. */
const NEIGHBOURS = 4;
/** The stretch of road on which a line is watched: what the farthest tower of all reaches from the cell. */
const WATCHED = Math.max(...Object.values(TOWERS).flat().map(rangeOf));
/** How far off a tower may have a part in it: one that lights has, as soon as its light may fall on that road. */
const partFrom = ({ kind, level }: Pick<Stand, 'kind' | 'level'>): number => {
  const light = lightOf(TOWERS[kind][level]);
  return Math.max(NEIGHBOURS * UNIT, light > 0 ? WATCHED + light : 0);
};
/** How finely a road is looked at. */
const PACE = UNIT / 8;
/** They walk a little before and after it, for shots that are still in the air. */
const [BEFORE, AFTER] = [300, 700];
/** No line takes so long; it only stops what could never end. */
const MOST_STEPS = 6000;

interface Stand extends Hex {
  readonly kind: TowerKind;
  readonly level: number;
  readonly player: number;
}
interface Stretch {
  readonly road: number;
  readonly from: number;
  readonly to: number;
}

/** The road a tower sees most of, and the stretch of it to watch; none, if it reaches no road. */
function stretchOf({ map }: Level, { q, r }: Hex, range: number): Stretch | undefined {
  const middle = { q: q * UNIT, r: r * UNIT };
  let best: (Stretch & { readonly seen: number }) | undefined;
  map.roads.forEach((road, i) => {
    let [from, to, seen] = [-1, -1, 0];
    for (let distance = 0; distance <= road.length; distance += PACE) {
      const at = roadPoint(road, distance);
      const away = lengthSquared(at.q - middle.q, at.r - middle.r);
      if (away <= range * range) seen += 1;
      if (away > WATCHED * WATCHED) continue;
      if (from < 0) from = distance;
      to = distance;
    }
    if (seen > (best?.seen ?? 0)) best = { road: i, from, to, seen };
  });
  return best;
}

/** What a line loses on its way past these towers. Who falls stands up again at once: a blow counts for what it took. */
function lost(
  level: Level,
  wave: number,
  towers: readonly Stand[],
  { road, from, to }: Stretch,
  line: Line,
  health: number,
): number {
  if (towers.length === 0) return 0;
  const { enemy, count, apart } = LINES[line];
  const state: State = newGame(level, Math.max(...towers.map(({ player }) => player)) + 1, false);
  // Nobody here loses a life, and between waves the rules end nothing.
  state.lives = Number.MAX_SAFE_INTEGER;
  // Its hour: by night they take less in the dark.
  state.wave = wave;
  state.towers = towers.map((tower) => ({ ...tower, spent: 0, cooldown: 0 }));
  const start = Math.max(0, from - BEFORE);
  const end = Math.min(to + AFTER, (level.map.roads[road] as Road).length - ENEMIES[enemy].speed);
  const walkers = Array.from({ length: count }, (_, i) => ({
    ...{ id: i + 1, kind: enemy, road, maxHealth: health, health, moved: 0, slow: 0 },
    distance: start - i * apart,
  }));
  // Who has not come through the gate yet waits outside.
  let outside = walkers.filter(({ distance }) => distance < 0);
  state.foes = walkers.filter(({ distance }) => distance >= 0);
  let sum = 0;
  for (let i = 0; i < MOST_STEPS && outside.length + state.foes.length > 0; i++) {
    for (const foe of outside) foe.distance += ENEMIES[enemy].speed;
    state.foes.push(...outside.filter(({ distance }) => distance >= 0));
    outside = outside.filter(({ distance }) => distance < 0);
    const here = [...state.foes];
    const before = here.map((foe) => foe.health);
    step(level, state);
    here.forEach((foe, n) => {
      sum += (before[n] as number) - Math.max(0, foe.health);
      if (foe.health <= 0) foe.health = health;
    });
    state.foes = here.filter(({ distance }) => distance <= end);
  }
  return sum;
}

/** The wave a tower would meet: the one under way, or the next. */
export const waveAhead = (level: Level, { phase, wave }: Pick<State, 'phase' | 'wave'>): number =>
  Math.min(level.waves.length, phase === 'wave' ? wave : wave + 1);

export interface Trials {
  /** How many a tower of this kind and level (from 0) would be good for at a cell, in place of whatever stands there. */
  worthOf(state: State, hex: Hex, kind: TowerKind, towerLevel: number): Worth;
}

/** Keeps each answer until the wave or a neighbour is another. */
export function createTrials(level: Level): Trials {
  const kept = new Map<string, number>();
  let keptFor = 0;
  return {
    worthOf(state, hex, kind, towerLevel) {
      const wave = waveAhead(level, state);
      if (wave !== keptFor) kept.clear();
      keptFor = wave;
      const others: Stand[] = state.towers
        .filter(
          (tower) =>
            (tower.q !== hex.q || tower.r !== hex.r) &&
            lengthSquared(tower.q - hex.q, tower.r - hex.r) * UNIT * UNIT <= partFrom(tower) * partFrom(tower),
        )
        .map(({ q, r, kind, level, player }) => ({ q, r, kind, level, player }));
      const mine: Stand = { q: hex.q, r: hex.r, kind, level: towerLevel, player: 0 };
      const stretch = stretchOf(level, hex, rangeOf(TOWERS[kind][towerLevel]));
      const past = (towers: readonly Stand[], line: Line, on: Stretch, health: number) => {
        const key = JSON.stringify([line, on, towers]);
        const known = kept.get(key);
        if (known !== undefined) return known;
        const loss = lost(level, wave, towers, on, line, health);
        kept.set(key, loss);
        return loss;
      };
      const count = (line: Line) => {
        if (!stretch) return 0;
        const health = healthOf(level, wave, LINES[line].enemy);
        return (
          Math.max(0, past([...others, mine], line, stretch, health) - past(others, line, stretch, health)) / health
        );
      };
      return { crowd: count('crowd'), armour: count('armour'), large: count('large') };
    },
  };
}

/** How many cells of road are in reach, each counted once however many roads share it; without those of `lit`. */
export const roadSeen = ({ map }: Level, hex: Hex, range: number, lit?: Lit): number =>
  map.cells.filter(
    (cell) =>
      cell.ground === 'road' &&
      lengthSquared(cell.q - hex.q, cell.r - hex.r) * UNIT * UNIT <= range * range &&
      !lit?.has(hexKey(cell)),
  ).length;
