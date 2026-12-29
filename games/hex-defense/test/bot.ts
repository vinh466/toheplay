// A simple player for the tests: it builds where the most road is in reach, then upgrades, whenever it can pay.
import { TOWERS, type TowerKind } from '../content/units.ts';
import { allowed, type Command, command, newGame, type State, step } from '../rules/game.ts';
import { hexKey } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { GameMap } from '../rules/map.ts';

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

/** Plays a whole game. `plan` is the order of towers to build; after `width` towers it upgrades before it builds more. */
export function playBot(level: Level, plan: readonly TowerKind[], width: number, limit = 60 * 60 * 20): Played {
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
  while (state.phase !== 'won' && state.phase !== 'lost' && state.step < limit) {
    for (;;) {
      const built = state.towers.length;
      const kind = plan[built % plan.length] as TowerKind;
      const place = places[built];
      const build: Command | undefined = place && { type: 'build', player: 0, q: place.q, r: place.r, kind };
      const weakest = state.towers
        .filter((tower) => tower.level < TOWERS[tower.kind].length - 1)
        .sort((a, b) => a.level - b.level)[0];
      const next: Command | undefined =
        built >= width && weakest ? { type: 'upgrade', player: 0, q: weakest.q, r: weakest.r } : build;
      if (!next || !allowed(level, state, next) || !give(next)) break;
    }
    if (state.phase === 'ready') {
      if (state.wave > 0) livesAfter.push(state.lives);
      give({ type: 'wave', player: 0 });
    }
    step(level, state);
  }
  return { state, log, livesAfter };
}
