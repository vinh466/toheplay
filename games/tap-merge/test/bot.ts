// Players made of a few lines, for the tests that play whole games.
import { nextInt } from '@toheplay/rules';
import { type Cell, cellAt, matches, type State, shuffle, type TapResult, tap } from '../rules/index.ts';

/** Every block that merges, with how many it would take in. */
const choices = (state: State): { cell: Cell; size: number }[] =>
  state.grid
    .map((_, index) => ({ cell: cellAt(index), size: matches(state.grid, cellAt(index)).length }))
    .filter(({ size }) => size > 0);

/** One move: any block that merges, as a child taps, or one of the biggest groups; a shuffle when nothing merges. */
export function step(state: State, draw: number, greedy: boolean): TapResult | ReturnType<typeof shuffle> {
  const all = choices(state);
  if (all.length === 0) return shuffle(state);
  const most = Math.max(...all.map(({ size }) => size));
  const wanted = greedy ? all.filter(({ size }) => size === most) : all;
  return tap(state, (wanted[nextInt(draw, 0, wanted.length - 1).value] as { cell: Cell }).cell);
}
