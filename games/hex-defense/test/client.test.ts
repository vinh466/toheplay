import { inspectSaveData, manifestSchema } from '@toheplay/contract';
import { describe, expect, it } from 'vitest';
import type { Lamps } from '../client/campaign.ts';
import { createClock, MAX_FRAME_MS, READING_PACE, STEP_MS } from '../client/clock.ts';
import { isState, readSave as read, type Save, writeSave as write } from '../client/save.ts';
import type { KeptSettings } from '../client/settings/store.ts';
import { walk } from '../client/ui/board.ts';
import { FIRST_LEVEL as LEVEL, LEVELS, levelById } from '../content/levels.ts';
import manifest from '../game.json' with { type: 'json' };
import { command, newGame, type State, start, step } from '../rules/game.ts';
import { fromOffset, hexKey } from '../rules/hex.ts';
import { type Level, RULES } from '../rules/level.ts';
import type { Cell, GameMap } from '../rules/map.ts';
import { spots } from './bot.ts';

const NONE: KeptSettings = { all: {}, maps: {} };
const readSave = (raw: unknown) => read(raw, LEVELS);
const writeSave = (save: Save) => write(save, LEVELS);
const LAMPS: Lamps = { first: ['held'], 'later-level': ['held', 'whole'] };
/** Settings for every level to come, each with a value of its own. */
const FULL: KeptSettings = {
  all: { reading: 'same', 'picture.touch': 'simple' },
  maps: Object.fromEntries(
    Array.from({ length: 16 }, (_, i) => [`level-${i}`, { reading: 'slow', 'picture.mouse': 'fine' }]),
  ),
};

/** The fullest game there can be: a tower on every cell, in the thick of the last wave. */
function fullest(): State {
  const state = newGame(LEVEL);
  state.gold = [1_000_000];
  state.lives = 100_000;
  for (const { q, r } of spots(LEVEL.map)) command(LEVEL, state, { type: 'build', player: 0, q, r, kind: 'frost' });
  state.wave = 9;
  command(LEVEL, state, { type: 'wave', player: 0 });
  for (let i = 0; i < 380; i++) step(LEVEL, state);
  return state;
}

describe('the save', () => {
  it('comes back as it was, within the budget at its fullest', () => {
    const game = fullest();
    expect(game.foes.length).toBeGreaterThan(10);
    const data = writeSave({ speed: 2, settings: FULL, lamps: LAMPS, game });
    expect(inspectSaveData(data, manifestSchema.parse(manifest).budgets.saveBytes)).toBeUndefined();
    expect(readSave(JSON.parse(JSON.stringify(data)))).toEqual({
      speed: 2,
      settings: FULL,
      lamps: LAMPS,
      game,
      dropped: false,
    });
  });

  it('never throws, whatever lies where in it, and a keep that was held stays held', () => {
    const level = levelById('duong-tach') as Level;
    const won = { ...start(level, {}), phase: 'won' as const, wave: 10 };
    const good = JSON.parse(JSON.stringify(writeSave({ speed: 1, settings: NONE, lamps: {}, game: won })));
    const junk = [null, true, -1, 0.5, 'x', [], [null], [[]], {}, { q: null }, [{}], [{ kind: 'arrow', form: 'x' }]];
    for (const value of junk) {
      for (const key of Object.keys(good)) expect(() => readSave({ ...good, [key]: value }), key).not.toThrow();
      for (const phase of ['ready', 'wave', 'won', 'lost'])
        for (const key of [...Object.keys(good.game), 'fires', 'tally', 'options']) {
          const game = { ...good.game, phase, [key]: value };
          expect(() => readSave({ ...good, game }), `${phase}, ${key}: ${JSON.stringify(value)}`).not.toThrow();
        }
    }
    // Where it says nothing that reads of its rules, it was won by those of the map.
    for (const options of [null, undefined, 'x', []])
      expect(readSave({ ...good, game: { ...good.game, options } }).lamps).toEqual({ [level.id]: ['held', 'whole'] });
    expect(readSave({ ...good, game: { ...good.game, options: { ...won.options, forms: 0 } } }).lamps).toEqual({});
  });

  it('drops a game that does not read, and keeps the speed', () => {
    const game = fullest();
    const good = JSON.parse(JSON.stringify(writeSave({ speed: 3, settings: NONE, lamps: LAMPS, game })));
    for (const spoil of [
      { level: 'nowhere' },
      { level: 'constructor' },
      { foes: [{ ...game.foes[0], road: 1 }] },
      { phase: 'resting' },
      { gold: [-1] },
      { gold: [] },
      { towers: [{ q: 0, r: 0, kind: 'laser', level: 0, player: 0, spent: 0, cooldown: 0 }] },
      { foes: [{}] },
      { wave: 99 },
      { phase: 'ready', wave: 10 },
      { waveStep: 1_000_000 },
      { towers: [{ ...LEVEL.map.roads[0]?.cells[4], kind: 'arrow', level: 0, player: 0, spent: 50, cooldown: 0 }] },
      { towers: [{ ...spots(LEVEL.map)[0], kind: 'arrow', level: 3, player: 0, spent: 50, cooldown: 0 }] },
      { step: 0.5 },
      { tally: null },
      { tally: {} },
      { tally: { ...game.tally, waves: [{}] } },
      { tally: { ...game.tally, waves: [{ through: { laser: 1 }, players: [] }] } },
      { tally: { ...game.tally, waves: [{ through: {}, players: [] }] } },
      { tally: { ...game.tally, waves: Array(11).fill(game.tally?.waves[0]) } },
      { tally: { ...game.tally, towers: { '0,0': { wave: 1, all: 1 } } } },
      { tally: { ...game.tally, towers: { '0,0': { wave: 1, all: 0.5, felled: 0 } } } },
      { tally: { ...game.tally, ice: { 1: ['frost', 1] } } },
      { tally: { ...game.tally, ice: { 1: ['frost', 0, 'constructor'] } } },
    ]) {
      expect(readSave({ ...good, game: { ...good.game, ...spoil } }), JSON.stringify(spoil)).toMatchObject({
        speed: 3,
        settings: NONE,
        lamps: LAMPS,
        game: null,
        dropped: true,
      });
    }
    const nothing = { speed: 1, settings: NONE, lamps: {}, game: null, dropped: false };
    for (const raw of [null, 7, 'x', [], {}, { version: 2 }, { version: 9, game: 4 }]) {
      expect(readSave(raw)).toEqual(nothing);
    }
  });

  it('drops a game of other rules or of a changed level, says so only if it was not over, and keeps the speed', () => {
    const good = JSON.parse(JSON.stringify(writeSave({ speed: 3, settings: FULL, lamps: LAMPS, game: fullest() })));
    const lost = { speed: 3, settings: FULL, lamps: LAMPS, game: null, dropped: true };
    expect(readSave({ ...good, rules: RULES - 1 })).toMatchObject(lost);
    expect(readSave({ ...good, rules: RULES + 1 })).toMatchObject(lost);
    expect(readSave({ ...good, hash: '0'.repeat(64) })).toMatchObject(lost);
    // The save as it was before levels were files, and before there were settings.
    const { level, ...rest } = good.game;
    const old = { version: 1, speed: 3, game: { map: level, ...rest } };
    expect(readSave(old)).toMatchObject({ ...lost, settings: NONE, lamps: {} });
    const won = { ...old, game: { ...old.game, phase: 'won' } };
    expect(readSave(won)).toEqual({ ...lost, settings: NONE, lamps: {}, dropped: false });
  });

  it('keeps the tallies, and takes a game without them', () => {
    const { tally, ...rest } = fullest();
    expect(Object.keys(tally?.ice ?? {}).length, 'somebody is held').toBeGreaterThan(0);
    const good = JSON.parse(JSON.stringify(writeSave({ speed: 1, settings: NONE, lamps: {}, game: { ...rest } })));
    expect(readSave(good).game).toEqual(rest);
    expect(readSave({ ...good, game: { ...rest, tally } }).game?.tally).toEqual(tally);
  });

  it('says nothing about a lost game in which nothing was done', () => {
    const untouched = JSON.parse(
      JSON.stringify(writeSave({ speed: 2, settings: NONE, lamps: {}, game: newGame(LEVEL) })),
    );
    expect(readSave({ ...untouched, rules: RULES - 1 })).toEqual({
      speed: 2,
      settings: NONE,
      lamps: {},
      game: null,
      dropped: false,
    });
  });

  it('is not a game of this level if it has a tower the level does not open', () => {
    expect(isState(fullest(), LEVEL)).toBe(true);
    expect(isState(fullest(), { ...LEVEL, towers: ['arrow', 'cannon'] })).toBe(false);
  });

  it('keeps the speed and the settings when there is no game', () => {
    const data = JSON.parse(JSON.stringify(writeSave({ speed: 2, settings: FULL, lamps: LAMPS, game: null })));
    expect(readSave(data)).toEqual({
      speed: 2,
      settings: FULL,
      lamps: LAMPS,
      game: null,
      dropped: false,
    });
  });
});

describe('the clock', () => {
  it('takes every step a game needs, only later, while one reads', () => {
    const clock = createClock();
    let steps = 0;
    for (let i = 0; i < 100; i++) steps += clock.advance(STEP_MS, READING_PACE).steps;
    expect(steps).toBeCloseTo(100 * READING_PACE, -0.5);
  });

  it('takes the same steps on a slow screen and on a fast one', () => {
    const count = (frame: number) => {
      const clock = createClock();
      let steps = 0;
      for (let i = 0; i < Math.round(3000 / frame); i++) steps += clock.advance(frame, 1).steps;
      return steps;
    };
    expect(count(1000 / 120)).toBeCloseTo(60, -0.5);
    expect(count(1000 / 30)).toBeCloseTo(60, -0.5);
  });

  it('drops a long gap instead of leaping, and goes faster on request', () => {
    expect(createClock().advance(60_000, 1).steps).toBe(MAX_FRAME_MS / STEP_MS);
    expect(createClock().advance(STEP_MS, 3).steps).toBe(3);
  });
});

describe('the arrow keys on the map', () => {
  // Odd rows lie half a cell to the right; `#` is road, `t` a tree.
  const cells = ['..#.', '.t..', '....'].flatMap((line, row) =>
    [...line].map((mark, column): Cell => {
      const ground = mark === '#' ? 'road' : mark === 't' ? 'tree' : 'grass';
      return { ...fromOffset(column, row), ground, height: 0, river: 0, bridge: false };
    }),
  );
  const map: GameMap = { ...LEVEL.map, cells, byKey: new Map(cells.map((cell) => [hexKey(cell), cell])) };
  const from = (column: number, row: number, key: string) => walk(map, fromOffset(column, row), key);

  it('step over what cannot hold a tower, and keep the column', () => {
    expect(from(1, 0, 'ArrowRight')).toEqual(fromOffset(3, 0));
    expect(from(1, 0, 'ArrowDown')).toEqual(fromOffset(1, 2));
    expect(from(1, 2, 'ArrowUp')).toEqual(fromOffset(1, 0));
    expect(from(2, 1, 'ArrowLeft')).toEqual(fromOffset(0, 1));
  });

  it('stop at the edge, and other keys do nothing', () => {
    expect(from(3, 0, 'ArrowRight')).toBeUndefined();
    expect(from(0, 2, 'ArrowDown')).toBeUndefined();
    expect(from(1, 0, 'Enter')).toBeUndefined();
    expect(from(1, 0, 'toString')).toBeUndefined();
  });
});
