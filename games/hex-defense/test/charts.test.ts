// The figures of a finished game (client/hud/charts.ts): they say what the tally says, they praise and never rank, and
// they are read in every box they may be given.
import { describe, expect, it } from 'vitest';
import { axisFor, type Chart, chartsOf, goodOf, HIGH, LEAST } from '../client/hud/charts.ts';
import { type Good, planOf } from '../client/hud/charts-paint.ts';
import { dealtBy, told } from '../client/hud/figures.ts';
import type { Thing } from '../client/hud/what.ts';
import { broken, FONTS } from '../client/hud/where.ts';
import { copyFor } from '../client/ui/copy.ts';
import { LEVELS } from '../content/levels.ts';
import { newGame, type State } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { type Deeds, newTally, type WaveBook } from '../rules/tally.ts';
import { playBot } from './bot.ts';
import { apart, inside, widthOf } from './standing.ts';

const LEVEL = LEVELS[0] as Level;
const vi = copyFor('vi');

const chartIn = (list: readonly Thing[], player = 0): Chart => {
  const face = list.find(({ id }) => id === `chart-${player}`)?.face;
  if (face?.as !== 'lent') throw new Error('no chart');
  return face.data as Chart;
};
const goodIn = (list: readonly Thing[], player = 0) => {
  const face = list.find(({ id }) => id === `good-${player}`)?.face;
  return face?.as === 'lent' ? (face.data as Good).text : undefined;
};
const deeds = (dealt: Deeds['dealt'], more: Partial<Deeds> = {}): Deeds => ({
  dealt,
  felled: 0,
  held: 0,
  added: 0,
  ...more,
});
const gameOf = (...waves: Deeds[][]): State => ({
  ...newGame(LEVEL),
  tally: { ...newTally(), waves: waves.map((players): WaveBook => ({ through: {}, players })) },
});
/** A game of so many waves, in which each kind dealt more and more. */
const long = (waves: number, most: number) =>
  gameOf(
    ...Array.from({ length: waves }, (_, i) => {
      const part = Math.round((most * (i + 1)) / waves / 6);
      return [deeds({ arrow: 3 * part, cannon: 2 * part, frost: part }, { felled: 9, held: 100 })];
    }),
  );

describe('the columns', () => {
  it('say what the tally of a played game says, wave by wave and kind by kind', () => {
    const { state } = playBot(LEVEL, ['arrow', 'cannon', 'frost', 'arrow'], 5);
    const books = state.tally?.waves.map(({ players }) => players[0] as Deeds) ?? [];
    expect(books.length).toBeGreaterThan(3);
    const chart = chartIn(chartsOf(state, vi));
    expect(chart.columns.map(({ wave, all }) => [wave, all])).toEqual(books.map((book, i) => [i + 1, dealtBy(book)]));
    for (const [i, { all, parts }] of chart.columns.entries()) {
      expect(parts.reduce((sum, { count }) => sum + count, 0)).toBe(all);
      expect(Object.fromEntries(parts.map(({ kind, count }) => [kind, count]))).toEqual(books[i]?.dealt);
    }
    for (const { kind, count } of chart.kinds)
      expect(count).toBe(told(books.reduce((sum, { dealt }) => sum + (dealt[kind] ?? 0), 0)));
    const most = Math.max(...books.map(dealtBy));
    expect(chart.columns[chart.best - 1]?.all).toBe(most);
    expect(chart.top).toBeGreaterThanOrEqual(most);
  });

  it('keep the order of the kinds in every column, whoever did more', () => {
    const chart = chartIn(chartsOf(gameOf([deeds({ frost: 9, arrow: 1 })], [deeds({ cannon: 5, arrow: 90 })]), vi));
    const order = chart.kinds.map(({ kind }) => kind);
    for (const { parts } of chart.columns)
      expect(parts.map(({ kind }) => kind)).toEqual(order.filter((kind) => parts.some((part) => part.kind === kind)));
  });

  it('have an axis of round numbers, with one to three lines over the ground', () => {
    for (const most of [1, 2, 3, 4, 7, 10, 29, 31, 99, 100, 101, 640, 1500, 1501, 98_765, 1_000_000]) {
      const { top, every } = axisFor(most);
      expect(String(every)).toMatch(/^[125]0*$/);
      expect(top).toBeGreaterThanOrEqual(most);
      expect(top - every, `${most} needs the last line`).toBeLessThan(most);
      expect([1, 2, 3]).toContain(top / every);
    }
  });

  it('are not there without a tally, after one wave, or when nothing was dealt', () => {
    const { tally: _tally, ...uncounted } = long(5, 100);
    expect(chartsOf(uncounted, vi)).toEqual([]);
    expect(chartsOf(newGame(LEVEL), vi)).toEqual([]);
    const ids = (state: State) => chartsOf(state, vi).map(({ id }) => id);
    expect(ids(gameOf([deeds({ arrow: 5 }, { felled: 1 })]))).toEqual(['good-0']);
    expect(ids(gameOf([deeds({})], [deeds({})]))).toEqual([]);
  });

  it('are told as a table to who cannot see them', () => {
    const [chart] = chartsOf(gameOf([deeds({ arrow: 40, cannon: 12_000 })], [deeds({})]), vi);
    expect(chart?.says).toBe(
      `Sát thương qua từng đợt. Đợt 1: ${told(12_040)} (Cung 40, Pháo ${told(12_000)}). Đợt 2: 0.`,
    );
  });
});

describe('a good thing about a player', () => {
  it('is what the player did most of among all, and not the same measure for all', () => {
    const state = gameOf([
      deeds({ arrow: 500 }, { felled: 30 }),
      deeds({ frost: 100 }, { felled: 2, held: 4000, added: 90 }),
    ]);
    const seats = [
      { player: 0, name: 'An' },
      { player: 1, name: 'Bình' },
    ];
    const list = chartsOf(state, vi, seats);
    expect(goodIn(list, 0)).toBe('Tháp của An đã hạ 30 con');
    expect(goodIn(list, 1)).toBe('Tháp của Bình giúp tháp khác đánh thêm 90');
  });

  it('for one alone is what the picture does not show, if it is worth a word', () => {
    const said = (more: Partial<Deeds>) => goodIn(chartsOf(gameOf([deeds({ arrow: 1000 }, more)]), vi));
    expect(said({ felled: 12, held: 2000, added: 150 })).toBe('Tháp của bạn giúp tháp khác đánh thêm 150');
    expect(said({ felled: 12, held: 2000, added: 99 })).toBe('Tháp của bạn giữ chậm quái 50 giây');
    expect(said({ felled: 12, held: 1100, added: 99 })).toBe('Tháp của bạn đã hạ 12 con');
    expect(said({})).toBeUndefined();
  });

  it('names nobody last: no player is told of another, and each keeps the seat', () => {
    const state = gameOf(
      [deeds({ arrow: 1 }, { felled: 1 }), deeds({ arrow: 900 }, { felled: 90 })],
      [deeds({}), deeds({})],
    );
    const seats = [
      { player: 0, name: 'An' },
      { player: 1, name: 'Bình' },
    ];
    const list = chartsOf(state, vi, seats);
    expect(list.map(({ id }) => id)).toEqual(['good-0', 'good-1', 'chart-0', 'chart-1']);
    expect(goodIn(list, 0)).toBe('Tháp của An đã hạ 1 con');
    expect(chartIn(list, 0).top, 'one scale for all').toBe(chartIn(list, 1).top);
    expect(goodOf(state.tally as never, 2), 'who did not play').toBeUndefined();
  });
});

describe('in every box', () => {
  const BOXES = [LEAST.chart.w, 240, 268, 324, 394].flatMap((w) =>
    [LEAST.chart.h, HIGH.chart, 220].map((h) => ({ x: 20, y: 30, w, h })),
  );
  const GAMES = { short: long(2, 50), first: long(10, 4_000), long: long(25, 98_000), huge: long(12, 900_000) };

  for (const [name, state] of Object.entries(GAMES))
    for (const locale of ['vi', 'en'] as const)
      it(`${name}, ${locale}: nothing on another, nothing outside`, () => {
        const chart = chartIn(chartsOf(state, copyFor(locale)));
        for (const box of BOXES) {
          const { plot, label, ticks, columns, wide, legend } = planOf(chart, box, widthOf);
          const text = (
            words: string,
            x: number,
            y: number,
            align: number,
            font: { size: number; isBold?: boolean },
          ) => {
            const w = widthOf(words, font);
            return { x: x - w * align, y: y - 6, w, h: 12 };
          };
          const foot = plot.y + plot.h;
          const words = [
            text(label.text, label.x, label.y, 0.5, FONTS.value),
            text(chart.wave, plot.x - 7, foot + 13, 1, FONTS.about),
            ...ticks
              .filter(({ isTold }) => isTold)
              .map(({ value, y }) => text(told(value), plot.x - 7, y, 1, FONTS.about)),
            ...columns
              .filter(({ isTold }) => isTold)
              .map(({ wave, x }) => text(String(wave), x, foot + 13, 0.5, FONTS.about)),
            ...chart.kinds.flatMap((kind, i) => {
              const y = legend.y + (i + 0.5) * legend.each;
              return [
                text(kind.name, legend.x + 16, y, 0, FONTS.about),
                ...(legend.isBrief ? [] : [text(kind.count, legend.x + legend.w, y, 1, FONTS.value)]),
              ];
            }),
          ];
          for (const [i, word] of words.entries()) {
            expect(inside(word, { ...box, x: box.x - 0.5, w: box.w + 1 }), `${i} in ${box.w} × ${box.h}`).toBe(true);
            for (const other of words.slice(i + 1))
              expect(apart(word, other), `${i} in ${box.w} × ${box.h}`).toBe(true);
          }
          // A column is seen, and there is land between it and the next.
          const pitch = plot.w / columns.length;
          expect(wide).toBeGreaterThanOrEqual(1.5);
          expect(wide).toBeLessThanOrEqual(24);
          expect(pitch - wide).toBeGreaterThanOrEqual(1);
          if (columns.length <= 12 && box.w > 300) expect(legend.isBrief, 'a phone has room for the sums').toBe(false);
          expect(plot.h).toBeGreaterThan(40);
          expect(legend.each).toBeGreaterThanOrEqual(15);
          expect(plot.x + plot.w).toBeLessThan(legend.x);
        }
      });

  it('a good thing has at most two lines', () => {
    const counts = { felled: 9_999, held: 200_000, added: 99_999 };
    for (const what of ['felled', 'held', 'added'] as const)
      for (const locale of ['vi', 'en'] as const)
        for (const [name, w] of [
          [undefined, LEAST.good.w],
          ['Hoàng Anh', 268],
        ] as const) {
          const state = gameOf([deeds({ arrow: 99_999 }, { [what]: counts[what] })]);
          const said = goodIn(chartsOf(state, copyFor(locale), [{ player: 0, ...(name && { name }) }])) ?? '';
          expect(said).toContain(told(what === 'held' ? 5000 : counts[what]));
          expect(broken(said, w - 28, FONTS.value, widthOf).length, said).toBeLessThanOrEqual(2);
        }
  });
});
