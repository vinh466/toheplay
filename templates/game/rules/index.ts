// The rules, and nothing else: no screen, no clock, no Math.random. The same moves always give the same game, so a test
// plays it without a browser. The whole state is one plain object, which is also what is saved.
//
// Touching a lamp changes it and the ones beside it, above and below. A board begins with every lamp lit and some
// touches done, so it can always be solved: by the same touches.
import { nextInt, type Rules, rngFromSeed } from '@toheplay/rules';

export interface State {
  /** From 1. */
  round: number;
  /** Row by row. */
  lit: boolean[];
  touches: number;
  /** Where the next board's luck comes from. */
  rng: number;
}

export type Move = { readonly type: 'touch'; readonly lamp: number } | { readonly type: 'next' };

/** Lamps on each side of the board: 3 in the first rounds, 5 at most. */
export const sideOf = (round: number): number => Math.min(5, 3 + Math.floor((round - 1) / 3));

/** The lamp itself and the ones beside it on a board of `side` × `side`. */
export function reach(lamp: number, side: number): number[] {
  const [row, column] = [Math.floor(lamp / side), lamp % side];
  return [
    lamp,
    ...(row > 0 ? [lamp - side] : []),
    ...(row < side - 1 ? [lamp + side] : []),
    ...(column > 0 ? [lamp - 1] : []),
    ...(column < side - 1 ? [lamp + 1] : []),
  ];
}

const touched = (lit: readonly boolean[], lamp: number): boolean[] => {
  const changed = reach(lamp, Math.sqrt(lit.length));
  return lit.map((on, at) => (changed.includes(at) ? !on : on));
};

/** A new board: `round + 2` different lamps were touched, 8 at most. */
function board(round: number, rng: number): State {
  const count = sideOf(round) ** 2;
  const lamps = Array.from({ length: count }, (_, lamp) => lamp);
  let lit = lamps.map(() => true);
  let luck = rng;
  for (let n = 0; n < Math.min(8, round + 2); n++) {
    const draw = nextInt(luck, 0, lamps.length - 1);
    luck = draw.state;
    lit = touched(lit, lamps.splice(draw.value, 1)[0] ?? 0);
  }
  return { round, lit, touches: 0, rng: luck };
}

export const isWon = (state: State): boolean => state.lit.every(Boolean);

export const rules: Rules<State, Move> = {
  init: (seed) => board(1, rngFromSeed(seed)),
  apply(state, move) {
    if (move.type === 'next') return isWon(state) ? board(state.round + 1, state.rng) : state;
    if (isWon(state) || state.lit[move.lamp] === undefined) return state;
    return { ...state, lit: touched(state.lit, move.lamp), touches: state.touches + 1 };
  },
};

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

/** The game a save holds, or `null` when it is not one: then a new game begins. Never trust what comes back. */
export function restore(save: unknown): State | null {
  if (typeof save !== 'object' || save === null) return null;
  const { round, lit, touches, rng } = save as Partial<Record<keyof State, unknown>>;
  if (!isCount(round) || round < 1 || !isCount(touches) || !isCount(rng) || rng >= 2 ** 32) return null;
  if (!Array.isArray(lit) || lit.length !== sideOf(round) ** 2 || !lit.every((on) => typeof on === 'boolean'))
    return null;
  return { round, lit, touches, rng };
}
