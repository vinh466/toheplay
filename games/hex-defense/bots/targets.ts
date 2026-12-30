// What the balance is held against (docs/product/games/hex-defense.md, Balance). A level is measured once; each target
// reads the measure and says whether it is met. "Dễ" and "Khó" are the enemies' health times 0.5 and 1.5.
import type { TowerKind } from '../content/units.ts';
import type { Lean } from './player.ts';

export const EASY = 0.5;
export const HARD = 1.5;

/** How far from the wish the ordinary player's wins may be, and how often the good one wins at least; of 100 games. */
export const AS_WISHED = 10;
export const NEARLY_ALWAYS = 98;

/** What was measured on one level. Wins are of 100 games. */
export interface Measure {
  readonly id: string;
  /** Chapter and level, as "2.4". */
  readonly place: string;
  readonly wish: number;
  readonly strength: number;
  readonly wins: {
    readonly weakAtEasy: number;
    readonly weak: number;
    readonly ordinary: number;
    readonly ordinaryAtHard: number;
    readonly good: number;
  };
  /** Of the ordinary player's wins, those without a life lost. */
  readonly clean: number;
  /** The ordinary player with this kind alone, and with all but it. */
  readonly alone: Readonly<Record<TowerKind, number>>;
  readonly lacking: Readonly<Record<TowerKind, number>>;
  /** The good player with this kind alone, at "Khó". */
  readonly aloneAtHard: Readonly<Record<TowerKind, number>>;
  /** How strong the enemies may be for the good player without this kind, as a part of what they may be with all. */
  readonly without: Readonly<Record<TowerKind, number>>;
  /** What the good player learnt by practising here. */
  readonly lean: Lean;
  /** How long the ordinary player's game takes at normal speed, building between waves aside. */
  readonly minutes: number;
}

export interface Target {
  readonly name: string;
  /** What is wrong, one line for each; none if it is met. */
  readonly missed: (all: readonly Measure[]) => string[];
}

const chapter = ({ place }: Measure): number => Number(place.split('.')[0]);
const LAST_CHAPTER = 4;
const each =
  (says: (one: Measure) => string | false) =>
  (all: readonly Measure[]): string[] =>
    all.flatMap((one) => {
      const wrong = says(one);
      return wrong ? [`${one.place} ${one.id}: ${wrong}`] : [];
    });
const kinds = (record: Readonly<Record<TowerKind, number>>) => Object.entries(record) as [TowerKind, number][];

export const TARGETS: readonly Target[] = [
  {
    name: `the ordinary player wins as often as wished, give or take ${AS_WISHED}`,
    missed: each(({ wins, wish }) => Math.abs(wins.ordinary - wish) > AS_WISHED && `${wins.ordinary}, wished ${wish}`),
  },
  {
    name: `the good player always wins (${NEARLY_ALWAYS} of 100)`,
    missed: each(({ wins }) => wins.good < NEARLY_ALWAYS && `${wins.good}`),
  },
  {
    name: 'the weak player wins 85 at "Dễ", but for the last chapter',
    missed: each((one) => chapter(one) < LAST_CHAPTER && one.wins.weakAtEasy < 85 && `${one.wins.weakAtEasy}`),
  },
  {
    name: 'good wins at least as often as ordinary, and ordinary as weak',
    missed: each(
      ({ wins }) =>
        (wins.good < wins.ordinary || wins.ordinary < wins.weak) && `${wins.good}, ${wins.ordinary}, ${wins.weak}`,
    ),
  },
  {
    name: 'from the second level on, one kind alone wins at most half as often for the ordinary player as all do',
    missed: each(({ place, wins, alone }) => {
      const much = kinds(alone).filter(([, rate]) => rate > wins.ordinary / 2);
      return place !== '1.1' && much.length > 0 && much.map(([kind, rate]) => `${kind} ${rate}`).join(', ');
    }),
  },
  {
    name: 'from the second level on, one kind alone never wins at "Khó"',
    missed: each(({ place, aloneAtHard }) => {
      const some = kinds(aloneAtHard).filter(([, rate]) => rate > 0);
      return place !== '1.1' && some.length > 0 && some.map(([kind, rate]) => `${kind} ${rate}`).join(', ');
    }),
  },
  {
    name: 'every kind earns its place: over all levels, without it the good player holds a tenth less',
    missed: (all) =>
      kinds(all[0]?.without ?? ({} as Record<TowerKind, number>)).flatMap(([kind]) => {
        const mean = all.reduce((sum, { without }) => sum + without[kind], 0) / all.length;
        return mean > 0.9 ? [`${kind}: ${mean.toFixed(2)}`] : [];
      }),
  },
  {
    name: 'every kind earns its place: over all levels, without it the ordinary player wins a tenth less often',
    missed: (all) =>
      kinds(all[0]?.lacking ?? ({} as Record<TowerKind, number>)).flatMap(([kind]) => {
        const sum = (rate: (one: Measure) => number) => all.reduce((total, one) => total + rate(one), 0);
        const part = sum(({ lacking }) => lacking[kind]) / sum(({ wins }) => wins.ordinary);
        return part > 0.9 ? [`${kind}: ${part.toFixed(2)}`] : [];
      }),
  },
  {
    name: 'in the last chapter at most 40 of 100 wins are without a loss',
    missed: each((one) => chapter(one) === LAST_CHAPTER && one.clean > 40 && `${one.clean}`),
  },
  {
    name: 'a game takes 5 to 20 minutes',
    missed: each(({ minutes }) => (minutes < 5 || minutes > 20) && `${minutes}`),
  },
];
