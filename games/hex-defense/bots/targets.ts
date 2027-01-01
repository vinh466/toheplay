// What the balance is held against (docs/product/games/hex-defense.md, Balance). A level is measured once; each target
// reads the measure and says whether it is met.
import { isShooterKind, type TowerKind } from '../content/units.ts';
import type { Hurry, Lean } from './player.ts';
import { EASY_WINS, HARD_WINS } from './strength.ts';

/** How far from the wish the ordinary player's wins may be, and how often the good one wins at least; of 100 games. */
export const AS_WISHED = 10;
export const NEARLY_ALWAYS = 98;
/** How often who is good wins at "Khó" at least. */
const MOSTLY = 60;

/** For each kind that a level opens. */
type ByKind = Readonly<Partial<Record<TowerKind, number>>>;

/** What was measured on one level. Wins are of 100 games. */
export interface Measure {
  readonly id: string;
  /** All it was measured with, in one name (test/bench.ts): another one means that it has to be measured again. */
  readonly with: string;
  /** Chapter and level, as "2.4". */
  readonly place: string;
  readonly wish: number;
  readonly strength: number;
  /** "Dễ" and "Khó", in percent of that strength. */
  readonly grades: { readonly easy: number; readonly hard: number };
  readonly wins: {
    readonly weakAtEasy: number;
    readonly weak: number;
    readonly ordinary: number;
    readonly ordinaryAtHard: number;
    readonly good: number;
    readonly goodAtHard: number;
  };
  /** Of the ordinary player's wins, those without a life lost. */
  readonly clean: number;
  /** Of the games it lost, those in which a boss got through. */
  readonly toBoss: number;
  /** The ordinary player with this kind alone, and with all but it. */
  readonly alone: ByKind;
  readonly lacking: ByKind;
  /** The good player with this kind alone, at "Khó". */
  readonly aloneAtHard: ByKind;
  /** How strong the enemies may be for the good player without this kind, as a part of what they may be with all. */
  readonly without: ByKind;
  /** What the good player learnt by practising here. */
  readonly lean: Lean;
  /** Which tower it finishes before others, where the level opens last forms. */
  readonly hurry?: Hurry;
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
const kinds = (record: ByKind) => Object.entries(record) as [TowerKind, number][];
/** Every kind that some level opens, with what was measured where it is open. */
const opened = (all: readonly Measure[]): readonly (readonly [TowerKind, readonly Measure[]])[] =>
  [...new Set(all.flatMap(({ without }) => kinds(without).map(([kind]) => kind)))].map((kind) => [
    kind,
    all.filter(({ without }) => without[kind] !== undefined),
  ]);

/** In hundredths, as it is told and written down: the search behind it is no finer than five of them. */
const isOverNine = (part: number): boolean => Math.round(100 * part) > 90;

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
    missed: each(
      (one) => chapter(one) < LAST_CHAPTER && one.wins.weakAtEasy < 100 * EASY_WINS && `${one.wins.weakAtEasy}`,
    ),
  },
  {
    name: 'the ordinary player wins 10 to 25 of 100 at "Khó"',
    missed: each(
      ({ wins: { ordinaryAtHard: wins } }) =>
        (wins < 100 * HARD_WINS.least || wins > 100 * HARD_WINS.most) && `${wins}`,
    ),
  },
  {
    name: `the good player wins at least ${MOSTLY} of 100 at "Khó"`,
    missed: each(({ wins }) => wins.goodAtHard < MOSTLY && `${wins.goodAtHard}`),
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
      opened(all).flatMap(([kind, where]) => {
        const mean = where.reduce((sum, { without }) => sum + (without[kind] ?? 0), 0) / where.length;
        return isOverNine(mean) ? [`${kind}: ${mean.toFixed(2)}`] : [];
      }),
  },
  {
    name: 'every kind earns its place: over all levels, without it the ordinary player wins a tenth less often',
    missed: (all) =>
      opened(all).flatMap(([kind, where]) => {
        const sum = (rate: (one: Measure) => number) => where.reduce((total, one) => total + rate(one), 0);
        const part = sum(({ lacking }) => lacking[kind] ?? 0) / sum(({ wins }) => wins.ordinary);
        return isOverNine(part) ? [`${kind}: ${part.toFixed(2)}`] : [];
      }),
  },
  {
    name: 'where one can build a light, the ordinary player without it wins at least 10 of 100 less',
    missed: each(({ wins, lacking }) => {
      const idle = kinds(lacking).filter(([kind, rate]) => !isShooterKind(kind) && wins.ordinary - rate < 10);
      return idle.length > 0 && idle.map(([kind, rate]) => `${kind} ${rate}, with it ${wins.ordinary}`).join(', ');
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

/**
 * What is missed and left for now; why is in the plan's log of 2026-12-30 (td-balance). Written down here by whoever
 * answers for the balance, with the reason, and never by the one whose level misses it.
 */
export const KNOWN_MISSES: Readonly<Record<string, readonly string[]>> = {
  'the good player always wins (98 of 100)': ['3.2 bon-cua: 66', '3.4 hai-cang: 96'],
  'the weak player wins 85 at "Dễ", but for the last chapter': ['3.2 bon-cua: 65', '3.4 hai-cang: 75'],
  'the good player wins at least 60 of 100 at "Khó"': ['3.2 bon-cua: 25'],
  'good wins at least as often as ordinary, and ordinary as weak': ['3.2 bon-cua: 66, 70, 4'],
  // The waves of the first level with last forms are for a third time what bows alone hold in fewer than half of the games;
  // now frost alone does in more, and cannons alone hold it at "Khó", which comes with the level's neighbours.
  'from the second level on, one kind alone wins at most half as often for the ordinary player as all do': [
    '2.3 duong-tach: frost 46',
  ],
  // More health does not mend it: cannons alone win none only at 200 percent, and there the ordinary player wins none either.
  'from the second level on, one kind alone never wins at "Khó"': ['2.3 duong-tach: cannon 40, frost 20'],
  'a game takes 5 to 20 minutes': ['1.1 dao-nho: 4.1', '3.2 bon-cua: 4.9'],
};

/** What these levels miss: what is new, what we know of, and what is listed as known and is missed no more. */
export function missesOf(all: readonly Measure[]): { fresh: string[]; known: string[]; gone: string[] } {
  const missed = TARGETS.flatMap(({ name, missed }) => missed(all).map((line) => `${line} (${name})`));
  const listed = Object.entries(KNOWN_MISSES).flatMap(([name, lines]) => lines.map((line) => `${line} (${name})`));
  return {
    fresh: missed.filter((line) => !listed.includes(line)),
    known: missed.filter((line) => listed.includes(line)),
    gone: listed.filter((line) => !missed.includes(line)),
  };
}
