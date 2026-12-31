// The lesson of the first level, played through: each line comes when it helps, and goes when it is done.
import { describe, expect, it } from 'vitest';
import { goodCell, type Learning, lessonOf } from '../client/lesson.ts';
import { taught } from '../client/screens.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL as LEVEL, LEVELS } from '../content/levels.ts';
import { command, newGame, type State, step } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { spots } from './bot.ts';

const at = (state: State, chosen?: Hex, around: readonly string[] = []): Learning => ({
  ...{ levels: LEVELS, level: LEVEL, state, me: 0, chosen, around: () => around },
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

describe('before the first night', () => {
  const dark = LEVELS.find(({ look: { hours } }) => hours.some(({ hour }) => hour === 'night')) as Level;
  const falls = (dark.look.hours.find(({ hour }) => hour === 'night')?.from ?? 0) - 1;
  const at = (state: State, level = dark, levels: readonly Level[] = LEVELS, chosen?: Hex): Learning => ({
    ...{ levels, level, state, me: 0, chosen, around: () => [] },
  });
  const after = (wave: number): State => ({ ...newGame(dark), wave, gold: [500] });

  it('it is said what the dark does, beside the wave that brings it, and only then', () => {
    expect(lessonOf(at(after(falls)))).toEqual({ step: 'dark', by: 'coming' });
    for (const wave of [0, falls - 1, falls + 1]) expect(lessonOf(at(after(wave))), `after ${wave}`).toBeUndefined();
    expect(lessonOf(at({ ...after(falls), phase: 'wave' })), 'the wave has begun').toBeUndefined();
    expect(lessonOf(at(after(falls), dark, LEVELS, cell)), 'nothing over what one looks at').toBeUndefined();
  });

  it('but not to who has a lamp, nor where there is none, nor again on a later land', () => {
    const lit = after(falls);
    const [free] = spots(dark.map);
    expect(command(dark, lit, { type: 'build', player: 0, q: free?.q ?? 0, r: free?.r ?? 0, kind: 'lamp' })).toBe(true);
    expect(lessonOf(at(lit))).toBeUndefined();
    const bare: Level = { ...dark, towers: ['arrow'] };
    expect(lessonOf(at(after(falls), bare, [LEVEL, bare]))).toBeUndefined();
    const later: Level = { ...dark, id: 'later' };
    expect(lessonOf(at(after(falls), later, [LEVEL, dark, later]))).toBeUndefined();
  });

  it('in the numbers of the rules', () => {
    const say = (locale: 'vi' | 'en') => taught(at(after(falls)), false, () => ({ x: 0, y: 0 }), copyFor(locale))?.text;
    expect(say('vi')).toBe('Đêm xuống. Trong tối quái chỉ mất 7 phần 10 mỗi đòn: xây Đèn cạnh đường.');
    expect(say('en')).toBe('Night falls. In the dark a hit takes only 7 parts of 10: build a Lamp by the road.');
  });
});
