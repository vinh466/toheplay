import { inspectSaveData, manifestSchema } from '@toheplay/contract';
import { describe, expect, it } from 'vitest';
import { createClock, MAX_FRAME_MS, STEP_MS } from '../client/clock.ts';
import { readSave, writeSave } from '../client/save.ts';
import { FIRST_MAP as MAP } from '../content/maps.ts';
import manifest from '../game.json' with { type: 'json' };
import { command, newGame, type State, step } from '../rules/game.ts';
import { spots } from './bot.ts';

/** The fullest game there can be: a tower on every cell, in the thick of the last wave. */
function fullest(): State {
  const state = newGame(MAP);
  state.gold = [1_000_000];
  state.lives = 100_000;
  for (const { q, r } of spots(MAP)) command(MAP, state, { type: 'build', player: 0, q, r, kind: 'frost' });
  state.wave = 9;
  command(MAP, state, { type: 'wave', player: 0 });
  for (let i = 0; i < 380; i++) step(MAP, state);
  return state;
}

describe('the save', () => {
  it('comes back as it was, within the budget at its fullest', () => {
    const game = fullest();
    expect(game.foes.length).toBeGreaterThan(10);
    const data = writeSave({ speed: 2, game });
    expect(inspectSaveData(data, manifestSchema.parse(manifest).budgets.saveBytes)).toBeUndefined();
    expect(readSave(JSON.parse(JSON.stringify(data)))).toEqual({ speed: 2, game });
  });

  it('drops a game that does not read, and keeps the speed', () => {
    const good = JSON.parse(JSON.stringify(writeSave({ speed: 3, game: fullest() })));
    for (const spoil of [
      { map: 'nowhere' },
      { phase: 'resting' },
      { gold: [-1] },
      { gold: [] },
      { towers: [{ q: 0, r: 0, kind: 'laser', level: 0, player: 0, spent: 0, cooldown: 0 }] },
      { foes: [{}] },
      { wave: 99 },
      { phase: 'ready', wave: 10 },
      { waveStep: 1_000_000 },
      { towers: [{ ...MAP.road[4], kind: 'arrow', level: 0, player: 0, spent: 50, cooldown: 0 }] },
      { towers: [{ ...spots(MAP)[0], kind: 'arrow', level: 3, player: 0, spent: 50, cooldown: 0 }] },
      { step: 0.5 },
    ]) {
      expect(readSave({ ...good, game: { ...good.game, ...spoil } }), JSON.stringify(spoil)).toEqual({
        speed: 3,
        game: null,
      });
    }
    for (const raw of [null, 7, 'x', [], {}, { version: 2 }]) expect(readSave(raw)).toEqual({ speed: 1, game: null });
  });
});

describe('the clock', () => {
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
