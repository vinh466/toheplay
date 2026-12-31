// The figures of a finished game, for whoever shows its end: one good thing about each player, and what each one's
// towers dealt, wave by wave. A list of things like any other of the HUD: `height` is what each would like, and each is
// drawn within whatever box it is given, from `LEAST` on. The players keep the order of their seats and nobody is
// measured against another; no gold, lamp or award hangs on a figure. No page here, so a test asks it.
import { isShooterKind, type ShooterKind, TOWERS, type TowerKind } from '../../content/units.ts';
import type { State } from '../../rules/game.ts';
import type { Deeds, Tally } from '../../rules/tally.ts';
import type { Copy } from '../ui/copy.ts';
import { FIGURES_WORDS } from '../ui/figures-words.ts';
import { drawChart, drawGood, type Good } from './charts-paint.ts';
import { dealtBy, secondsOf, told } from './figures.ts';
import type { Thing } from './what.ts';

/** How high each would like to be, in the HUD's points. */
export const HIGH = { good: 40, chart: 130 } as const;
/** The least each is read at: how high, and how wide. */
export const LEAST = { good: { w: 230, h: 36 }, chart: { w: 200, h: 96 } } as const;
/** With one wave there is no "wave by wave". */
const LEAST_WAVES = 2;
/** Less than this is no praise: a part of all damage, and seconds. `[A]` */
const WORTH = { added: 0.1, held: 30 } as const;

/** Whose towers. Without a name it is the one who looks. */
export interface Seat {
  readonly player: number;
  readonly name?: string;
}

/** What one picture shows. */
export interface Chart {
  readonly title: string;
  /** Under the columns stand the numbers of the waves; before them this word. */
  readonly wave: string;
  readonly columns: readonly { readonly wave: number; readonly all: number; readonly parts: Dealt }[];
  /** Each kind that dealt something, in its colour, with all it dealt. The first stands at the foot of the columns. */
  readonly kinds: readonly { readonly kind: ShooterKind; readonly name: string; readonly count: string }[];
  /** The one axis: from nothing to `top`, with a line at each `every`. The same for all players. */
  readonly top: number;
  readonly every: number;
  /** The highest column, the only one with its number on it. */
  readonly best: number;
}
type Dealt = readonly { readonly kind: ShooterKind; readonly count: number }[];

/** Lines at round numbers, at most three over the ground. */
export function axisFor(most: number): Pick<Chart, 'top' | 'every'> {
  for (let ten = 1; ; ten *= 10)
    for (const one of [1, 2, 5]) {
      const every = one * ten;
      if (most <= 3 * every) return { every, top: Math.max(1, Math.ceil(most / every)) * every };
    }
}

const sum = (list: readonly number[]): number => list.reduce((all, one) => all + one, 0);
const deedsOf = ({ waves }: Tally, player: number): Deeds[] =>
  waves.flatMap(({ players }) => (players[player] ? [players[player]] : []));

/**
 * What a player did most of, against all who played. For one alone every share is the whole, so the first of the list
 * that is worth a word is told: what is not seen on the picture beside it goes before what is.
 */
export function goodOf(
  tally: Tally,
  player: number,
): (Pick<Good, 'icon'> & { what: 'added' | 'held' | 'felled'; count: number }) | undefined {
  const all = tally.waves.flatMap(({ players }) => players);
  const own = deedsOf(tally, player);
  const dealt = sum(all.map(dealtBy));
  const facts = (['added', 'held', 'felled'] as const).map((what) => {
    const read = (deeds: readonly Deeds[]) => sum(deeds.map((one) => one[what]));
    const [count, team] = [read(own), read(all)];
    const isWorth =
      count > 0 &&
      (what === 'added' ? count >= WORTH.added * dealt : what === 'held' ? secondsOf(count) >= WORTH.held : true);
    return { what, count, share: isWorth ? count / team : 0 };
  });
  const [best] = facts.toSorted((a, b) => b.share - a.share);
  if (!best || best.share === 0) return undefined;
  const { what, count } = best;
  return { what, count: what === 'held' ? secondsOf(count) : count, icon: what === 'felled' ? 'sword' : 'check' };
}

/** Of the players in the order given: one good thing about each, then a chart of each. Nothing of a game without a tally. */
export function chartsOf(
  { tally }: State,
  copy: Pick<Copy, 'locale' | 'towers'>,
  seats: readonly Seat[] = [{ player: 0 }],
): Thing[] {
  if (!tally) return [];
  const words = FIGURES_WORDS[copy.locale].chart;
  const goods = seats.flatMap(({ player, name }): Thing[] => {
    const good = goodOf(tally, player);
    if (!good) return [];
    const text = words[good.what](words.whose(name), told(good.count));
    const face = { icon: good.icon, text };
    return [
      {
        ...{ id: `good-${player}`, place: 'next', says: text, height: HIGH.good, least: LEAST.good },
        face: { as: 'lent', data: face, draw: drawGood(face) },
      },
    ];
  });

  const books = seats.map((seat) => ({ ...seat, waves: deedsOf(tally, seat.player) }));
  // One scale for all, or a small column of one would look like a large one of another.
  const axis = axisFor(Math.max(1, ...books.flatMap(({ waves }) => waves.map(dealtBy))));
  const charts = books.flatMap(({ player, name, waves }): Thing[] => {
    if (waves.length < LEAST_WAVES || sum(waves.map(dealtBy)) === 0) return [];
    // Always in this order, so that a kind has the same place in every column.
    const kinds = (Object.keys(TOWERS) as TowerKind[])
      .filter(isShooterKind)
      .filter((kind) => waves.some(({ dealt }) => dealt[kind]));
    const columns = waves.map((deeds, i) => ({
      ...{ wave: i + 1, all: dealtBy(deeds) },
      parts: kinds.flatMap((kind) => (deeds.dealt[kind] ? [{ kind, count: deeds.dealt[kind] }] : [])),
    }));
    const best = columns.reduce((highest, one) => (one.all > highest.all ? one : highest)).wave;
    const chart: Chart = {
      ...{ title: words.title(name), wave: words.wave, columns, best, ...axis },
      kinds: kinds.map((kind) => {
        const count = told(sum(waves.map(({ dealt }) => dealt[kind] ?? 0)));
        return { kind, name: copy.towers[kind], count };
      }),
    };
    // Aloud it is the table that the picture stands for.
    const table = columns.map(({ wave, all, parts }) =>
      words.says(wave, told(all), parts.map(({ kind, count }) => `${copy.towers[kind]} ${told(count)}`).join(', ')),
    );
    return [
      {
        ...{
          id: `chart-${player}`,
          place: 'next',
          says: `${chart.title}. ${table.join(' ')}`,
          height: HIGH.chart,
          least: LEAST.chart,
        },
        face: { as: 'lent', data: chart, draw: drawChart(chart) },
      },
    ];
  });
  return [...goods, ...charts];
}
