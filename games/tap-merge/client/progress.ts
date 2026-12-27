// What a move changes in the save: the game under way, the best, stars and stamps, cards and badges. Pure, so a test
// plays whole games through it. The rules decide the move (rules/); this decides when a way of playing is finished.
import { type Day, dailyStars } from '../content/daily.ts';
import { LEVEL_BY_ID, levelStars } from '../content/levels.ts';
import { BADGES, CARDS } from '../content/notebook.ts';
import { dailyDateOf, type Exponent, type GameEvent, type Mode, type State } from '../rules/index.ts';
import type { Save } from './save.ts';

/** Days kept: more than a year of stamps, and a save that stays small. */
export const MAX_DAYS = 400;

/** The game to go on with in a way of playing, or `null`. A daily of another day is over. */
export function gameUnderWay(save: Save, mode: Mode, today: Day): State | null {
  const state = save.games[mode];
  if (!state || state.over) return null;
  return mode === 'daily' && dailyDateOf(state.level) !== today ? null : state;
}

/** How a game stands. A level ends when its block is made, a daily when its taps are spent; both, too, when stuck. */
export interface Outcome {
  readonly done: boolean;
  /** 0 to 3; always 0 in Vô Tận. */
  readonly stars: number;
}

export function outcome(state: State): Outcome {
  if (state.mode === 'journey') {
    const level = LEVEL_BY_ID.get(state.level ?? '');
    const stars = level ? levelStars(state, level) : 0;
    return { done: state.over || stars > 0, stars };
  }
  if (state.mode === 'daily') {
    const done = state.over || (state.moveLimit !== null && state.moves >= state.moveLimit);
    return { done, stars: done ? dailyStars(state.top) : 0 };
  }
  return { done: state.over, stars: 0 };
}

/** What a move brought, for the page to say. */
export interface Progress extends Outcome {
  readonly save: Save;
  readonly newCards: readonly Exponent[];
  readonly newBadges: readonly string[];
}

const feats = (save: Save) => ({ ...save, cards: Object.keys(save.cards).length });

/** Puts a game in its place, and its blocks in the notebook. */
export function begin(save: Save, state: State, today: Day): Save {
  return withBadges({
    ...save,
    last: state.mode,
    games: { ...save.games, [state.mode]: state },
    cards: withCards(save, state, [], today),
  });
}

/** The save after a move, and what the move brought. A finished game leaves its place at once. */
export function advance(save: Save, state: State, events: readonly GameEvent[], today: Day): Progress {
  const { done, stars } = outcome(state);
  const gathered = events.map((event) => (event.type === 'merge' ? event.from.length + 1 : 0));
  let next: Save = {
    ...save,
    last: state.mode,
    games: { ...save.games, [state.mode]: done ? null : state },
    cards: withCards(save, state, events, today),
    biggestGather: Math.max(save.biggestGather, ...gathered),
  };
  if (state.mode === 'classic') {
    // A game counts from its first move, and its points as they are made.
    const started = state.moves === 1 && gathered.some((count) => count > 0) ? 1 : 0;
    next = { ...next, best: Math.max(save.best, state.score), classicGames: save.classicGames + started };
  } else if (stars > 0 && state.level) {
    const day = dailyDateOf(state.level);
    if (day) next = { ...next, days: stamp(save.days, day, stars) };
    else {
      const levels = { ...save.levels, [state.level]: Math.max(save.levels[state.level] ?? 0, stars) };
      next = { ...next, levels, noShuffleLevels: save.noShuffleLevels + (state.shufflesUsed === 0 ? 1 : 0) };
    }
  }
  next = withBadges(next);
  return { done, stars, save: next, ...opened(save, next) };
}

/** The cards and badges that `after` has and `before` had not. */
export function opened(before: Save, after: Save): Pick<Progress, 'newCards' | 'newBadges'> {
  return {
    newCards: Object.keys(after.cards)
      .filter((exp) => !(exp in before.cards))
      .map(Number),
    newBadges: after.badges.filter((id) => !before.badges.includes(id)),
  };
}

/** The best result of a day stays; the oldest days leave first. */
function stamp(days: Save['days'], day: Day, stars: number): Save['days'] {
  const kept = { ...days, [day]: Math.max(days[day] ?? 0, stars) };
  return Object.fromEntries(Object.entries(kept).sort().slice(-MAX_DAYS));
}

function withCards(save: Save, state: State, events: readonly GameEvent[], today: Day): Save['cards'] {
  const made = events.flatMap((event) => (event.type === 'merge' ? [event.exp] : []));
  const cards: Record<string, [Day, number]> = { ...save.cards };
  for (const { exp } of CARDS) {
    if (!state.grid.includes(exp) && !made.includes(exp)) continue;
    const [first, times] = cards[exp] ?? [today, 0];
    cards[exp] = [first, times + made.filter((other) => other === exp).length];
  }
  return cards;
}

/** A badge once earned stays. */
function withBadges(save: Save): Save {
  const now = feats(save);
  const badges = BADGES.filter((badge) => save.badges.includes(badge.id) || badge.earned(now)).map((badge) => badge.id);
  return { ...save, badges };
}
