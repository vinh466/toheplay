// The lesson of the first level, played through: each line comes when it helps, and goes when it is done.
import { describe, expect, it, vi } from 'vitest';
import { goodCell, type Learning, lessonOf } from '../client/lesson.ts';
import type { LevelScene } from '../client/scene/scene.ts';
import { taught } from '../client/screens.ts';
import { createSeeing } from '../client/seeing.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL as LEVEL, LEVELS } from '../content/levels.ts';
import { command, newGame, type State, step } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { spots } from './bot.ts';

const at = (state: State, chosen?: Hex, around: readonly string[] = []): Learning => ({
  ...{ levels: LEVELS, level: LEVEL, state, me: 0, chosen, hasSeenAll: true, isBuilder: false, around: () => around },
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
    expect(lessonOf({ ...at(state), isBuilder: true }), 'who has built before begins without it').toBeUndefined();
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
    ...{ levels, level, state, me: 0, chosen, hasSeenAll: true, isBuilder: true, around: () => [] },
  });
  const after = (wave: number): State => ({ ...newGame(dark), wave, gold: [500] });

  it('it is said what the dark does, beside the wave that brings it, and only then', () => {
    expect(lessonOf(at(after(falls)))).toEqual({ step: 'dark', by: 'coming' });
    for (const wave of [1, falls - 1, falls + 1]) expect(lessonOf(at(after(wave))), `after ${wave}`).toBeUndefined();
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

describe('what is new with a level', () => {
  const levelOf = (id: string) => LEVELS.find((level) => level.id === id) as Level;
  const now = (level: Level, wave: number, more: Partial<Learning> = {}): Learning => ({
    ...{ levels: LEVELS, level, state: { ...newGame(level), wave }, me: 0, chosen: undefined },
    ...{ hasSeenAll: false, isBuilder: true, around: () => [], ...more },
  });
  /** The steps a level says over all its waves, to who does none of them. */
  const saidOn = (level: Level) =>
    Array.from({ length: level.waves.length }, (_, wave) => lessonOf(now(level, wave))).flatMap((lesson, wave) =>
      lesson ? [`${wave} ${lesson.step} by ${lesson.by}`] : [],
    );
  const waveWith = (level: Level, kind: string) =>
    level.waves.findIndex(({ groups }) => groups.some(({ enemy }) => enemy === kind));

  it('is one thing on each that has any, where one sees it, and nothing on the others', () => {
    const [river, gorge, fork] = ['song-cau', 'hem-nui', 'nga-ba'].map(levelOf) as [Level, Level, Level];
    const night = (fork.look.hours.find(({ hour }) => hour === 'night')?.from ?? 0) - 1;
    expect(Object.fromEntries(LEVELS.slice(1).map((level) => [level.id, saidOn(level)[0]]))).toEqual({
      'ho-giua-lang': undefined,
      'nga-ba': '0 gates by coming',
      'mong-ngua': undefined,
      'doi-bac-thang': '0 large by whole',
      'song-cau': `${waveWith(river, 'shell')} poison by coming`,
      'duong-tach': undefined,
      'hem-nui': `${waveWith(gorge, 'boulder')} runs by coming`,
    });
    expect(saidOn(fork)).toEqual(['0 gates by coming', `${night} dark by coming`]);
    for (const level of [levelOf('doi-bac-thang'), river, gorge]) expect(saidOn(level)).toHaveLength(1);
  });

  it('is gone when it is done or known, and while one looks at a cell', () => {
    const [hill, river] = [levelOf('doi-bac-thang'), levelOf('song-cau')];
    expect(lessonOf(now(hill, 0, { hasSeenAll: true }))).toBeUndefined();
    expect(lessonOf(now(hill, 0, { chosen: cell }))).toBeUndefined();
    const built = (level: Level, kind: 'arrow' | 'poison', wave: number) => {
      const [free] = spots(level.map) as [Hex];
      const state = { ...newGame(level), gold: [500] };
      expect(command(level, state, { type: 'build', player: 0, q: free.q, r: free.r, kind })).toBe(true);
      return { ...state, wave };
    };
    expect(lessonOf(now(hill, 0, { state: built(hill, 'arrow', 0) }))).toBeUndefined();
    const shells = waveWith(river, 'shell');
    expect(lessonOf(now(river, shells, { state: built(river, 'arrow', shells) }))?.step).toBe('poison');
    expect(lessonOf(now(river, shells, { state: built(river, 'poison', shells) }))).toBeUndefined();
  });

  it('the whole land counts as seen where it is on the glass or the player went there, not for the flight down to it', () => {
    vi.stubGlobal('document', { activeElement: null });
    const view = { isWhole: true, isNearest: false, hasHome: false };
    const seeing = createSeeing({
      level: LEVEL,
      scene: () => ({ view }) as unknown as LevelScene,
      warn: () => undefined,
    });
    const at = (isWhole: boolean) => {
      view.isWhole = isWhole;
      seeing.view();
      return seeing.hasSeenAll;
    };
    expect(at(true), 'a glass that holds it all').toBe(true);
    expect(at(false), 'one came down').toBe(false);
    expect(at(true)).toBe(true);
    expect(at(false), 'and has been there').toBe(true);
    vi.unstubAllGlobals();
  });

  it('keeps to where the keep was for as long as the land is being moved', () => {
    vi.stubGlobal('document', { activeElement: null });
    let x = 10;
    const scene = { view: {}, blockAt: () => ({ x, top: 0, low: 0, half: 0 }) };
    const seeing = createSeeing({ level: LEVEL, scene: () => scene as unknown as LevelScene, warn: () => undefined });
    expect(seeing.keepAt(true).x, 'nobody has asked yet').toBe(10);
    x = 20;
    expect(seeing.keepAt(true).x).toBe(10);
    expect(seeing.keepAt(false).x).toBe(20);
    vi.unstubAllGlobals();
  });
});
