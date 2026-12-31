// The table on which a tower is tried: the game's own rules on one stretch of road, some towers, and a line of enemies that
// walks past them. What a tower is worth is played on it (trial.ts), and so is the film of a last form (film.ts).
import { ENEMIES, rangeOf, TOWERS } from '../content/units.ts';
import { type Foe, type GameEvent, newGame, type State, step, type Tower } from './game.ts';
import { type Hex, lengthSquared, UNIT } from './hex.ts';
import type { Level } from './level.ts';
import { type Road, roadPoint } from './map.ts';
import { LINES, type Line } from './worth.ts';

/** The stretch of road on which a line is watched: what the farthest tower of all reaches from the cell, but for forms. */
export const WATCHED = Math.max(...Object.values(TOWERS).flat().map(rangeOf));
/** How finely a road is looked at. */
const PACE = UNIT / 8;
/** They walk a little before and after it, for shots that are still in the air. */
const [BEFORE, AFTER] = [300, 700];

export type Stand = Readonly<Pick<Tower, 'q' | 'r' | 'kind' | 'level' | 'player' | 'form' | 'aim'>>;
export interface Stretch {
  readonly road: number;
  readonly from: number;
  readonly to: number;
}

/** The road a tower sees most of, and the stretch of it to watch; none, if it reaches no road. */
export function stretchOf({ map }: Level, { q, r }: Hex, range: number, watched: number): Stretch | undefined {
  const middle = { q: q * UNIT, r: r * UNIT };
  let best: (Stretch & { readonly seen: number }) | undefined;
  map.roads.forEach((road, i) => {
    let [from, to, seen] = [-1, -1, 0];
    for (let distance = 0; distance <= road.length; distance += PACE) {
      const at = roadPoint(road, distance);
      const away = lengthSquared(at.q - middle.q, at.r - middle.r);
      if (away <= range * range) seen += 1;
      if (away > watched * watched) continue;
      if (from < 0) from = distance;
      to = distance;
    }
    if (seen > (best?.seen ?? 0)) best = { road: i, from, to, seen };
  });
  return best;
}

/** Who walks there, where the line ends, and the next step of it all. */
export interface Table {
  readonly state: State;
  /** How far along the road they are watched. */
  readonly end: number;
  /** The last of them is gone. */
  readonly isOver: boolean;
  /** One step. Gives who walked in it, those who fell too, and what happened. */
  next(): { readonly walked: Foe[]; readonly events: readonly GameEvent[] };
  /** Of these, those who are still watched go on. */
  keep(foes: readonly Foe[]): void;
}

export function tableOf(
  level: Level,
  wave: number,
  towers: readonly Stand[],
  { road, from, to }: Stretch,
  line: Line,
  health: number,
): Table {
  const { enemy, count, apart } = LINES[line];
  const { speed } = ENEMIES[enemy];
  const state: State = newGame(level, Math.max(...towers.map(({ player }) => player)) + 1, false);
  // Nobody here loses a life, and between waves the rules end nothing.
  state.lives = Number.MAX_SAFE_INTEGER;
  // Its hour: by night they take less in the dark.
  state.wave = wave;
  state.towers = towers.map((tower) => ({ ...tower, spent: 0, cooldown: 0 }));
  const start = Math.max(0, from - BEFORE);
  const end = Math.min(to + AFTER, (level.map.roads[road] as Road).length - speed);
  const walkers = Array.from({ length: count }, (_, i) => ({
    ...{ id: i + 1, kind: enemy, road, maxHealth: health, health, moved: 0, slow: 0 },
    distance: start - i * apart,
  }));
  // Who has not come through the gate yet waits outside.
  let outside = walkers.filter(({ distance }) => distance < 0);
  state.foes = walkers.filter(({ distance }) => distance >= 0);
  return {
    state,
    end,
    get isOver() {
      return outside.length + state.foes.length === 0;
    },
    next() {
      for (const foe of outside) foe.distance += speed;
      state.foes.push(...outside.filter(({ distance }) => distance >= 0));
      outside = outside.filter(({ distance }) => distance < 0);
      return { walked: [...state.foes], events: step(level, state) };
    },
    keep(foes) {
      state.foes = foes.filter(({ distance }) => distance <= end);
    },
  };
}
