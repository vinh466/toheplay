// A chosen cell as the HUD is asked about it, for the tests of what one can do there and of where it stands.
import { actionsOf } from '../client/hud/actions.ts';
import type { Looking } from '../client/hud/chosen.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL } from '../content/levels.ts';
import { TOWERS, type TowerKind } from '../content/units.ts';
import { newGame, type State } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';

export const copy = copyFor('vi');
/** The first land with all there is to build: one more than fits above a block. */
export const FULL: Level = { ...FIRST_LEVEL, towers: Object.keys(TOWERS) as TowerKind[] };
/** As many as the page promises room for, some of them twice while there are fewer kinds. */
export const SIX: Level = { ...FULL, towers: [...FULL.towers, ...FULL.towers].slice(0, 6) };
export const trials = { worthOf: () => ({ crowd: 7.4, armour: 1.6, large: 0.4 }) };
export const free = (level: Level) => level.map.cells.filter(({ ground }) => ground === 'grass');
/** With a tower of the middle level on a cell, or none. */
export const stateOf = (level: Level, cell: Hex, isBuilt: boolean): State => ({
  ...newGame(level),
  gold: [500],
  towers: isBuilt ? [{ q: cell.q, r: cell.r, kind: 'cannon', player: 0, level: 1, spent: 190, cooldown: 0 }] : [],
});
export function lookingAt(level: Level, state: State, cell: Hex, at?: string): Looking {
  const actions = actionsOf(level, state, 0, cell, copy);
  return { level, state, cell, actions, at, isReady: at !== undefined, isPointed: false, says: 'worth', trials };
}
