// What the screens that come after the first picture show of the open game and of the way so far: it joins the campaign,
// the rules and the words into the lists of hud/journey.ts. Pure. In the late file (late.ts).
import type { GradeId } from '../content/grades.ts';
import { lampsAt } from '../content/lamps.ts';
import { entryOf } from '../rules/entry.ts';
import type { State } from '../rules/game.ts';
import { gradeIn } from '../rules/grade.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { hourOf } from '../rules/light.ts';
import { isFree, optionsFor } from '../rules/options.ts';
import { gotThrough } from '../rules/tally.ts';
import { islandsOf, isUnderWay, type Lamps, lampsOf, nextAfter, waveAt } from './campaign.ts';
import { leaderOf } from './hud/boss.ts';
import { chartsOf } from './hud/charts.ts';
import { worstOf } from './hud/foes.ts';
import { ending, islands, scouting, tip } from './hud/journey.ts';
import type { Thing } from './hud/what.ts';
import { type Learning, lessonOf } from './lesson.ts';
import type { Copy } from './ui/copy.ts';
import { JOURNEY_WORDS } from './ui/journey-words.ts';
import { RULES_WORDS } from './ui/rules-words.ts';

/** So many kinds of those who got through are named at the end. */
const MOST_THROUGH = 3;

/** The open game, and the way it is a part of. */
export interface Way {
  readonly levels: readonly Level[];
  readonly lamps: Lamps;
  readonly level: Level;
  readonly state: State;
}

export interface Sailed extends Way {
  readonly picked: number;
  /** To leave the game under way was asked for, and asked back. */
  readonly isSure: boolean;
  /** The strength that is chosen for this island. */
  readonly grade: GradeId;
  /** What was chosen for the next game on a map (settings/store.ts). */
  rulesOf(map: string): Readonly<Record<string, string>>;
  /** Where each name belongs on the glass, and where the sea goes on. */
  readonly places: readonly Thing['at'][];
  readonly note: string;
}
export function sailing(sailed: Sailed, copy: Copy): Thing[] {
  const { levels, lamps, level, state, picked, isSure, grade, rulesOf, places, note } = sailed;
  const { locale } = copy;
  const wave = { wave: waveAt(level, state), waves: level.waves.length, grade: gradeIn(state) };
  const under = isUnderWay(state) ? { index: levels.indexOf(level), ...wave } : undefined;
  /** By whose rules one would play at "Khó" there: of the game that goes on, or as was chosen for the next one. */
  const optionsOf = (on: Level) =>
    under?.grade === 'hard' && on === level ? state.options : optionsFor(on.options, rulesOf(on.id));
  const isles = islandsOf(levels, lamps, state).map(({ level: on, isOpen, lamps: own }, i) => ({
    ...{ name: on.text?.name[locale], hint: on.text?.hint[locale] ?? '', isOpen, lamps: own, at: places[i] },
    isFree: isFree(optionsOf(on), on.options),
  }));
  return islands({ isles, picked, under, isSure, grade, beyond: places[isles.length], note }, copy);
}

export interface Over extends Omit<Way, 'lamps'> {
  /** Without them the way may go on where it seems to end. */
  readonly isAll: boolean;
}
/** `isCounted`: the player wants to see what the towers did. */
export function ended({ levels, isAll, level, state }: Over, isCounted: boolean, copy: Copy): Thing[] {
  const { lives, wave, phase, tally } = state;
  const isWon = phase === 'won';
  const isFreely = isFree(state.options, level.options);
  const next = isWon && !isFreely ? nextAfter(levels, level.id) : undefined;
  return ending(
    {
      ...{ isWon, lives, wave, waves: level.waves.length, towers: level.towers, lamps: lampsOf(state, level) },
      winnable: lampsAt(gradeIn(state)),
      // A game without a tally does not know who it was.
      through: tally ? worstOf(gotThrough(tally), MOST_THROUGH) : [],
      // The first is the last to go where there is no room for all.
      more: isCounted ? chartsOf(state, copy) : [],
      free: isFreely ? RULES_WORDS[copy.locale].now : undefined,
      isLast: isAll && !next,
      next: next && { name: next.text?.name[copy.locale], number: levels.indexOf(next) + 1 },
    },
    copy,
  );
}

/** What the next wave brings, in full. */
export function scouted(level: Level, { wave }: State, copy: Copy): Thing[] {
  const of = {
    hourOf: (n: number) => hourOf(level.look, n),
    leaderOf: (n: number) => leaderOf(level, n),
    entryOf: (n: number) => entryOf(level, n),
  };
  return scouting(level.waves[wave]?.groups ?? [], wave + 1, level.towers, copy, of);
}

/** The line of the lesson that holds now, and where it stands. `isAtOnce`: one touch builds. `off`: it keeps off that. */
export function taught(
  learning: Learning,
  isAtOnce: boolean,
  placeOf: (hex: Hex) => { readonly x: number; readonly y: number },
  copy: Copy,
  off?: Thing['off'],
): { readonly text: string; readonly thing: Thing } | undefined {
  const lesson = lessonOf(learning);
  if (!lesson) return undefined;
  const { step, at, by } = lesson;
  const text = JOURNEY_WORDS[copy.locale].lesson[isAtOnce && step === 'tower' ? 'towerAtOnce' : step];
  return { text, thing: tip(text, { ...(at ? { at: placeOf(at) } : by ? { by } : {}), off }) };
}
