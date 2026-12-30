// The lesson of the first level, played through: each line comes when it helps, and goes when it is done.
import { describe, expect, it } from 'vitest';
import { goodCell, type Learning, lessonOf } from '../client/lesson.ts';
import { taught } from '../client/screens.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL as LEVEL } from '../content/levels.ts';
import { command, newGame, type State, step } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';

const at = (state: State, chosen?: Hex, around: readonly string[] = []): Learning => ({
  ...{ level: LEVEL, state, me: 0, chosen, around: () => around },
});
const cell = goodCell(LEVEL) as Hex;
const towers = ['act-arrow', 'act-cannon', 'act-frost'];

/** Until the wave is over. */
function survive(state: State): void {
  state.lives = 1000;
  command(LEVEL, state, { type: 'wave', player: 0 });
  while (state.phase === 'wave') step(LEVEL, state);
}

describe('the lesson', () => {
  it('goes from the grass to a tower, to the horn, and to raising it', () => {
    const state = newGame(LEVEL);
    expect(lessonOf(at(state))).toEqual({ step: 'grass', at: cell });
    expect(lessonOf(at(state, cell, towers))).toEqual({ step: 'tower', by: 'act-arrow' });
    expect(lessonOf(at(state, cell, [...towers, 'card'])), 'the card says the rest').toBeUndefined();
    command(LEVEL, state, { type: 'build', player: 0, ...cell, kind: 'arrow' });
    expect(lessonOf(at(state))).toEqual({ step: 'horn', by: 'wave' });
    expect(lessonOf(at(state, cell, ['act-raise'])), 'nothing over what one looks at').toBeUndefined();

    survive(state);
    state.gold = [0];
    expect(lessonOf(at(state)), 'not enough gold').toBeUndefined();
    state.gold = [500];
    expect(lessonOf(at(state))).toEqual({ step: 'raise', at: cell });
    command(LEVEL, state, { type: 'upgrade', player: 0, ...cell });
    expect(lessonOf(at(state))).toBeUndefined();
  });

  it('is silent during a wave, and after the third', () => {
    const state = newGame(LEVEL);
    command(LEVEL, state, { type: 'build', player: 0, ...cell, kind: 'arrow' });
    command(LEVEL, state, { type: 'wave', player: 0 });
    state.lives = 1000;
    for (let i = 0; i < 40; i++) {
      step(LEVEL, state);
      expect(lessonOf(at(state))).toBeUndefined();
    }
    while (state.phase === 'wave') step(LEVEL, state);
    survive(state);
    survive(state);
    state.gold = [500];
    expect(state.wave).toBe(3);
    expect(lessonOf(at(state))).toBeUndefined();
  });

  it('does not ask for a tower of who calls the first wave without one', () => {
    const state = newGame(LEVEL);
    survive(state);
    expect(lessonOf(at(state))).toBeUndefined();
  });

  it('speaks of one touch where one is enough', () => {
    const say = (isAtOnce: boolean) =>
      taught(at(newGame(LEVEL), cell, towers), isAtOnce, () => ({ x: 0, y: 0 }), copyFor('vi'))?.text;
    expect(say(true)).toBe('Chọn một tháp để xây.');
    expect(say(false)).toContain('Chạm lần đầu để xem');
  });
});
