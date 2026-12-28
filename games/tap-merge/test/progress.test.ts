// Mỗi Ngày, Sổ Tay Khối and what each move changes in the save (packet tap-merge-modes).
import { describe, expect, it } from 'vitest';
import { advance, begin, gameUnderWay, MAX_DAYS, outcome } from '../client/progress.ts';
import { EMPTY_SAVE, readSave, type Save } from '../client/save.ts';
import { bestMonth, dailyGame, dailySeed, dailyStars, dayLabel, dayOf, recentDays } from '../content/daily.ts';
import { LEVELS } from '../content/levels.ts';
import { BADGES, CARDS } from '../content/notebook.ts';
import { DAILY_TAPS, type GameEvent, newGame, newLevelGame, type State } from '../rules/index.ts';
import { step } from './bot.ts';

const TODAY = '20261228';
const level = LEVELS[0];
if (!level) throw new Error('no levels');

/** Plays on from a save until the game is done, or for `most` moves. */
function play(save: Save, state: State, most = 5_000, today = TODAY) {
  let kept = begin(save, state, today);
  let now = state;
  const cards: number[] = [];
  const badges: string[] = [];
  for (let i = 0; i < most; i++) {
    const move = step(now, i, true);
    if (!move.ok) throw new Error(move.reason);
    now = move.state;
    const progress = advance(kept, now, move.events, today);
    kept = progress.save;
    cards.push(...progress.newCards);
    badges.push(...progress.newBadges);
    if (progress.done) return { save: kept, state: now, stars: progress.stars, cards, badges };
  }
  return { save: kept, state: now, stars: 0, cards, badges };
}

describe('the day', () => {
  it('is the local date of a moment', () => {
    expect(dayOf(new Date(2026, 11, 28, 0, 0, 1))).toBe('20261228');
    expect(dayOf(new Date(2026, 0, 5, 23, 59, 59))).toBe('20260105');
    expect(dayLabel('20261108')).toBe('8/11');
  });

  it('counts back over months and years', () => {
    const days = recentDays(28, new Date(2027, 0, 3, 12));
    expect(days).toHaveLength(28);
    expect([days[0], days[24], days[25], days.at(-1)]).toEqual(['20261207', '20261231', '20270101', '20270103']);
    expect(new Set(days).size).toBe(28);
  });

  it('counts the days of a month, in a row or not', () => {
    expect(bestMonth([])).toBe(0);
    expect(bestMonth(['20261101', '20261109', '20261130', '20261201'])).toBe(3);
  });

  it('gives everyone the same board, another one each day', () => {
    // v1's own seeds: FNV-1a of the date.
    expect(dailySeed('20261228')).toBe(2_187_371_222);
    expect(dailyGame(TODAY).grid.join('')).toBe('11132122112233122332322131112213212');
    expect(dailyGame(TODAY).grid).not.toEqual(dailyGame('20261229').grid);
    expect(dailyGame(TODAY)).toMatchObject({ mode: 'daily', level: 'daily-20261228', moveLimit: DAILY_TAPS });
  });

  it('gives stars at 1K, 2K and 4K', () => {
    expect([9, 10, 11, 12, 15].map(dailyStars)).toEqual([0, 1, 2, 3, 3]);
  });
});

describe('a daily', () => {
  it('ends at its 120 taps, stamps the day it began, and keeps the best of the day', () => {
    const { save, state } = play(EMPTY_SAVE, dailyGame(TODAY));
    expect(state.over || state.moves === DAILY_TAPS).toBe(true);
    expect(save.games.daily).toBeNull();
    const again = { ...dailyGame(TODAY), moves: DAILY_TAPS - 1 };
    const after = (top: number) => advance(save, { ...again, moves: DAILY_TAPS, top }, [], '20261229');
    expect(after(12)).toMatchObject({ done: true, stars: 3, save: { days: { [TODAY]: 3 } } });
    expect(advance(after(12).save, { ...again, moves: DAILY_TAPS, top: 10 }, [], TODAY).save.days[TODAY]).toBe(3);
    expect(outcome({ ...again, top: 12 })).toEqual({ done: false, stars: 0 });
  });

  it('gives no stamp below 1K', () => {
    const missed = { ...dailyGame(TODAY), moves: DAILY_TAPS, top: 9 };
    expect(advance(EMPTY_SAVE, missed, [], TODAY)).toMatchObject({ done: true, stars: 0, save: { days: {} } });
  });

  it('of yesterday is not gone on with', () => {
    const save = begin(EMPTY_SAVE, dailyGame('20261227'), '20261227');
    expect(gameUnderWay(save, 'daily', '20261227')).not.toBeNull();
    expect(gameUnderWay(save, 'daily', TODAY)).toBeNull();
  });

  it('keeps a bounded number of days, the newest', () => {
    const days = Object.fromEntries(recentDays(MAX_DAYS, new Date(2026, 11, 27)).map((day) => [day, 1]));
    const won = { ...dailyGame(TODAY), moves: DAILY_TAPS, top: 10 };
    const kept = Object.keys(advance({ ...EMPTY_SAVE, days }, won, [], TODAY).save.days);
    expect(kept).toHaveLength(MAX_DAYS);
    expect(kept.at(-1)).toBe(TODAY);
  });
});

describe('a level', () => {
  it('ends when its block is made, keeps its best stars, and leaves its place', () => {
    const won = { ...newLevelGame(level), top: level.target, moves: level.par.three };
    const first = advance(EMPTY_SAVE, won, [], TODAY);
    expect(first).toMatchObject({ done: true, stars: 3 });
    expect(first.save).toMatchObject({ levels: { 'c1-1': 3 }, noShuffleLevels: 1, games: { journey: null } });
    const slower = advance(first.save, { ...won, moves: level.par.two + 1, shufflesUsed: 1 }, [], TODAY);
    expect(slower).toMatchObject({ stars: 1, save: { levels: { 'c1-1': 3 }, noShuffleLevels: 1 } });
  });

  it('that is stuck ends with no star', () => {
    const stuck = { ...newLevelGame(level), over: true };
    expect(advance(EMPTY_SAVE, stuck, [], TODAY)).toMatchObject({ done: true, stars: 0, save: { levels: {} } });
  });
});

describe('the ways of playing', () => {
  it('never cost each other a game, through a reload too', () => {
    const classic = play(EMPTY_SAVE, newGame(3), 25);
    const journey = play(classic.save, newLevelGame(level), 5);
    const daily = play(journey.save, dailyGame(TODAY), 9);
    const back = readSave(JSON.parse(JSON.stringify(daily.save)));
    expect(back).toEqual(daily.save);
    expect(gameUnderWay(back, 'classic', TODAY)).toEqual(classic.state);
    expect(gameUnderWay(back, 'journey', TODAY)).toEqual(journey.state);
    expect(gameUnderWay(back, 'daily', TODAY)).toEqual(daily.state);
    expect(back.last).toBe('daily');
  });

  it('only Vô Tận moves the best score and counts its games, from the first move', () => {
    expect(begin(EMPTY_SAVE, newGame(3), TODAY).classicGames).toBe(0);
    const classic = play(EMPTY_SAVE, newGame(3), 25);
    expect(classic.save).toMatchObject({ classicGames: 1, best: classic.state.score });
    const journey = play(classic.save, newLevelGame(level), 5);
    expect(journey.save).toMatchObject({ classicGames: 1, best: classic.state.score });
  });
});

describe('Sổ Tay Khối', () => {
  it('has 20 cards, 2 to 1M, and 11 badges, in both languages', () => {
    expect(CARDS.map((card) => card.exp)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(BADGES.map((badge) => badge.id)).size).toBe(11);
    for (const { vi, en } of [...CARDS, ...BADGES])
      for (const text of [...Object.values(vi), ...Object.values(en)]) expect(text.trim()).not.toBe('');
  });

  it('opens a card once, on the day its block is first there, and counts the blocks made', () => {
    const start = begin(EMPTY_SAVE, newGame(3), '20261227');
    expect(Object.keys(start.cards)).toEqual(['1', '2', '3']);
    expect(start.cards['1']).toEqual(['20261227', 0]);
    const { save, cards, state } = play(start, newGame(3), 60);
    expect(cards).toEqual([...new Set(cards)]);
    expect(Object.keys(save.cards).map(Number)).toEqual(Array.from({ length: state.top }, (_, i) => i + 1));
    expect(save.cards['1']?.[0]).toBe('20261227');
    expect(save.cards['4']?.[1]).toBeGreaterThan(0);
  });

  it('gives every badge for its feat, once, and never takes one back', () => {
    const all: Save = {
      ...EMPTY_SAVE,
      best: 1_000_000,
      classicGames: 10,
      biggestGather: 20,
      noShuffleLevels: 1,
      levels: Object.fromEntries(LEVELS.filter(({ chapter }) => chapter === 1).map(({ id }) => [id, 3])),
      days: Object.fromEntries(recentDays(28, new Date(2026, 10, 28)).map((day) => [day, 1])),
      cards: Object.fromEntries(CARDS.map(({ exp }) => [exp, [TODAY, 1] as [string, number]])),
    };
    const full = begin(all, newGame(1), TODAY);
    expect(full.badges).toEqual(BADGES.map(({ id }) => id));
    expect(begin({ ...full, best: 0, days: {}, levels: {} }, newGame(2), TODAY).badges).toEqual(full.badges);
    expect(begin(EMPTY_SAVE, newGame(1), TODAY).badges).toEqual([]);
    expect(advance(full, { ...newGame(1), moves: 2 }, [], TODAY).newBadges).toEqual([]);
  });

  it('says a gather as the board does: the tapped block counts', () => {
    const from = Array.from({ length: 8 }, () => ({ col: 1, row: 0 }));
    const event: GameEvent = { type: 'merge', into: { col: 0, row: 0 }, from, steps: [], exp: 5, gained: 256 };
    expect(advance(EMPTY_SAVE, { ...newGame(1), moves: 1 }, [event], TODAY).newBadges).toEqual(['tap-9']);
  });
});

describe('the largest save', () => {
  it('stays far inside the budget of 64 KiB: every star, stamp, card and badge, and three games open', () => {
    const huge = (state: State): State => ({
      ...state,
      grid: state.grid.map(() => 52),
      top: 52,
      score: Number.MAX_SAFE_INTEGER,
      best: Number.MAX_SAFE_INTEGER,
      moves: 999_999,
      rng: 4_294_967_295,
    });
    const save: Save = {
      version: 1,
      palette: 'colorblind',
      taught: true,
      last: 'journey',
      games: { classic: huge(newGame(1)), journey: huge(newLevelGame(level)), daily: huge(dailyGame(TODAY)) },
      best: Number.MAX_SAFE_INTEGER,
      levels: Object.fromEntries(LEVELS.map(({ id }) => [id, 3])),
      days: Object.fromEntries(recentDays(MAX_DAYS, new Date(2026, 11, 28)).map((day) => [day, 3])),
      cards: Object.fromEntries(CARDS.map(({ exp }) => [exp, [TODAY, 999_999] as [string, number]])),
      badges: BADGES.map(({ id }) => id),
      classicGames: 999_999,
      biggestGather: 35,
      noShuffleLevels: 999_999,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(save)).length;
    expect(bytes).toBeLessThan(10_000);
    expect(bytes).toBeGreaterThan(5_000);
    console.info(`the largest save is ${bytes} bytes`);
  });
});
