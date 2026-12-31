// A simple player for the tests: it builds where the most road is in reach, then upgrades, whenever it can
// pay.
import { AIMS } from '../content/forms.ts';
import { TOWERS, type TowerKind } from '../content/units.ts';
import { allowed, type Command, command, newGame, type State, step } from '../rules/game.ts';
import { hexKey } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { GameMap } from '../rules/map.ts';
import { formsFor } from '../rules/options.ts';

export function spots(map: GameMap): { q: number; r: number }[] {
  // Roads may share cells; each counts once.
  const roads = [...new Map(map.roads.flatMap((road) => road.cells.map((cell) => [hexKey(cell), cell]))).values()];
  const reach = (q: number, r: number) =>
    roads.filter((cell) => {
      const dq = cell.q - q;
      const dr = cell.r - r;
      return dq * dq + dq * dr + dr * dr <= 4.9;
    }).length;
  return map.cells
    .filter((cell) => cell.ground === 'grass')
    .map(({ q, r }) => ({ q, r, reach: reach(q, r) }))
    .sort((a, b) => b.reach - a.reach || a.r - b.r || a.q - b.q);
}

export interface Played {
  readonly state: State;
  /** Every command taken, with the step it was given at. */
  readonly log: readonly (readonly [step: number, command: Command])[];
  readonly livesAfter: readonly number[];
}

export interface Habits {
  /** Sells its oldest tower after every second wave. */
  readonly sells?: boolean;
  /** Takes every last form there is before it builds more, and gives each tower an aim, another one with each wave. */
  readonly forms?: boolean;
  readonly limit?: number;
}

/** Every last form that some tower may take now, if it can be paid. */
const formsOpen = (level: Level, state: State): Command[] =>
  state.towers
    .flatMap(({ q, r, kind }) =>
      formsFor(kind, state.options).map((form) => ({ type: 'form', player: 0, q, r, form }) as const),
    )
    .filter((order) => allowed(level, { ...state, gold: [Number.MAX_SAFE_INTEGER] }, order));

/** Plays a whole game. `plan` is the order of towers to build; after `width` towers it upgrades before it builds more. */
export function playBot(
  level: Level,
  plan: readonly TowerKind[],
  width: number,
  { sells = false, forms = false, limit = 60 * 60 * 20 }: Habits = {},
): Played {
  const state = newGame(level);
  const places = spots(level.map);
  const log: [number, Command][] = [];
  const livesAfter: number[] = [];
  const give = (order: Command) => {
    const at = state.step;
    if (!command(level, state, order)) return false;
    log.push([at, order]);
    return true;
  };
  let cleared = 0;
  while (state.phase !== 'won' && state.phase !== 'lost' && state.step < limit) {
    if (sells && state.phase === 'ready' && state.wave > cleared) {
      cleared = state.wave;
      const oldest = state.towers[0];
      if (oldest && cleared % 2 === 0) give({ type: 'sell', player: 0, q: oldest.q, r: oldest.r });
    }
    for (;;) {
      const built = state.towers.length;
      const kind = plan[built % plan.length] as TowerKind;
      const place = places.find(({ q, r }) => !state.towers.some((tower) => tower.q === q && tower.r === r));
      const build: Command | undefined = place && { type: 'build', player: 0, q: place.q, r: place.r, kind };
      const weakest = state.towers
        .filter((tower) => tower.level < TOWERS[tower.kind].length - 1)
        .sort((a, b) => a.level - b.level)[0];
      const upgrade: Command | undefined = weakest && { type: 'upgrade', player: 0, q: weakest.q, r: weakest.r };
      const [form] = forms && !weakest ? formsOpen(level, state) : [];
      const next = built < width ? build : (upgrade ?? form ?? build);
      if (!next || !allowed(level, state, next) || !give(next)) break;
    }
    for (const [i, { q, r }] of forms ? state.towers.entries() : []) {
      const aim = AIMS[(i + state.wave) % AIMS.length];
      if (aim) give({ type: 'aim', player: 0, q, r, aim });
    }
    if (state.phase === 'ready') {
      if (state.wave > 0) livesAfter.push(state.lives);
      give({ type: 'wave', player: 0 });
    }
    step(level, state);
  }
  return { state, log, livesAfter };
}

/** A rich player's land with so many towers of every kind, `after` steps into a wave. */
export function inTheThick(level: Level, towers: number, wave: number, after: number): State {
  const state = newGame(level);
  state.gold = [100_000];
  state.lives = 100_000;
  for (const [i, { q, r }] of spots(level.map).slice(0, towers).entries()) {
    const kind = level.towers[i % level.towers.length] ?? 'arrow';
    command(level, state, { type: 'build', player: 0, q, r, kind });
    for (let n = 0; n < Math.floor(i / level.towers.length) % TOWERS[kind].length; n++)
      command(level, state, { type: 'upgrade', player: 0, q, r });
  }
  state.wave = wave - 1;
  command(level, state, { type: 'wave', player: 0 });
  for (let i = 0; i < after; i++) step(level, state);
  return state;
}
