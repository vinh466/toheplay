// A small game for the tests: roll dice of any size, keep every roll and the total.
import { nextInt, type RngState, type Rules, rngFromSeed } from '../../src/index.ts';

export interface DiceState {
  readonly rng: RngState;
  readonly rolls: readonly number[];
  readonly total: number;
}

export type DiceMove = { readonly roll: number };

export const dice: Rules<DiceState, DiceMove> = {
  init: (seed) => ({ rng: rngFromSeed(seed), rolls: [], total: 0 }),
  apply: (state, move) => {
    const draw = nextInt(state.rng, 1, move.roll);
    return { rng: draw.state, rolls: [...state.rolls, draw.value], total: state.total + draw.value };
  },
};

export function play(seed: number, moves: readonly DiceMove[]): DiceState {
  return moves.reduce(dice.apply, dice.init(seed));
}
