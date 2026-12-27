import { describe, expect, it } from 'vitest';
import { EMPTY_SAVE, readSave, type Save } from '../client/save.ts';
import { newGame, type State, tap } from '../rules/index.ts';

const roundTrip = (save: unknown) => readSave(JSON.parse(JSON.stringify(save)));

describe('readSave', () => {
  it('reads back exactly what was kept', () => {
    const save: Save = {
      ...EMPTY_SAVE,
      palette: 'neon',
      taught: true,
      best: 4096,
      games: { ...EMPTY_SAVE.games, classic: newGame(7, 4096) },
    };
    expect(roundTrip(save)).toEqual(save);
    expect(roundTrip(EMPTY_SAVE)).toEqual(EMPTY_SAVE);
  });

  it.each([[null], [undefined], [3], ['x'], [[]], [{}], [{ version: 2, best: 9 }]])('starts anew from %j', (raw) => {
    expect(readSave(raw)).toEqual(EMPTY_SAVE);
  });

  it('keeps the best score and the colours when the game under way is broken', () => {
    const broken = { ...newGame(7), grid: [1, 2, 3] };
    const read = roundTrip({ version: 1, palette: 'bold', taught: true, best: 50, games: { classic: broken } });
    expect(read).toEqual({ ...EMPTY_SAVE, palette: 'bold', taught: true, best: 50 });
  });

  it('falls back field by field', () => {
    const read = roundTrip({ version: 1, palette: 'plaid', taught: 'yes', best: -3, games: 'none' });
    expect(read).toEqual(EMPTY_SAVE);
    expect(roundTrip({ version: 1, best: 1.5 }).best).toBe(0);
  });

  it('drops only what it does not know: a level, a day, a card or a badge that is not there', () => {
    const read = roundTrip({
      ...EMPTY_SAVE,
      last: 'ranked',
      levels: { 'c1-1': 3, 'c9-9': 3, 'c1-2': 7 },
      days: { 20261228: 2, someday: 3, 20261227: 0 },
      cards: { 1: ['20261228', 4], 21: ['20261228', 4], 2: ['x', 4], 3: 5 },
      badges: ['tap-9', 'rich'],
      games: { classic: null, journey: newGame(1), daily: 'x' },
    });
    expect(read).toEqual({
      ...EMPTY_SAVE,
      levels: { 'c1-1': 3 },
      days: { 20261228: 2 },
      cards: { 1: ['20261228', 4] },
      badges: ['tap-9'],
    });
  });

  it('never loses a move: every state a game passes through reads back the same', () => {
    let state: State = newGame(11);
    for (let i = 0; i < 40; i++) {
      const cell = [...Array(35).keys()].map((n) => ({ col: n % 5, row: Math.floor(n / 5) }));
      const next = cell.map((at) => tap(state, at)).find((result) => result.ok);
      if (!next?.ok) break;
      state = next.state;
      expect(roundTrip({ ...EMPTY_SAVE, games: { ...EMPTY_SAVE.games, classic: state } }).games.classic).toEqual(state);
    }
    expect(state.moves).toBe(40);
  });
});
