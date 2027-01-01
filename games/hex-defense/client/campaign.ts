// The road of islands: which lamps a game gave, which islands are open, what comes next, and what the title offers. Pure,
// and the same with one level, two or sixteen: it reads the list of levels and never counts on how long it is.
//
// The lamps lie in every player's save by the level's id. So a level may be put in anywhere or change its land, but its
// id is never given another name, nor given to another level: its lamps would go out, and the island after it close.
import { LAMPS, type Lamp, lampsAt } from '../content/lamps.ts';
import type { State } from '../rules/game.ts';
import { gradeIn } from '../rules/grade.ts';
import type { Level } from '../rules/level.ts';
import { isFree } from '../rules/options.ts';

/** Each level's lamps by its id. A lamp that a newer game gave is carried along, and not shown. */
export type Lamps = Readonly<Record<string, readonly string[]>>;

type Ending = Pick<State, 'phase' | 'lives'> & {
  readonly options?: State['options'] | undefined;
  readonly grade?: unknown;
};

/** What a game won: nothing before its end, nothing when it was lost, and nothing in free play. */
export function lampsOf(ending: Ending, level: Pick<Level, 'lives' | 'options'>): Lamp[] {
  const { phase, lives, options } = ending;
  if (phase !== 'won' || isFree(options, level.options)) return [];
  return lampsAt(gradeIn(ending)).filter((lamp) => lamp !== 'whole' || lives >= level.lives);
}

/** The lamps with those of one more game. None is ever taken away: the best game of a level stays. */
export function withLamps(lamps: Lamps, id: string, won: readonly string[]): Lamps {
  const before = lamps[id] ?? [];
  const more = won.filter((lamp) => !before.includes(lamp));
  return more.length > 0 ? { ...lamps, [id]: [...before, ...more] } : lamps;
}

export const hasLamp = (lamps: Lamps, id: string, lamp: Lamp): boolean => lamps[id]?.includes(lamp) ?? false;

/** Something was done in this game: who loses it would miss it. */
export const isTouched = ({ wave, towers }: Pick<State, 'wave' | 'towers'>): boolean => wave > 0 || towers.length > 0;
/** It can go on, and something was done in it. */
export const isUnderWay = (game: Pick<State, 'phase' | 'wave' | 'towers'>): boolean =>
  game.phase !== 'won' && game.phase !== 'lost' && isTouched(game);

/** The wave that comes, or is under way. */
export const waveAt = ({ waves }: Pick<Level, 'waves'>, { phase, wave }: Pick<State, 'phase' | 'wave'>): number =>
  phase === 'ready' ? Math.min(wave + 1, waves.length) : wave;

/** What one comes back with. */
export interface Been {
  readonly lamps: Lamps;
  readonly game: Pick<State, 'phase' | 'wave' | 'towers'> | null;
  /** There was a game, and it cannot go on. */
  readonly dropped: boolean;
}
/** Nothing was ever done here: then the first level begins at once, without a title. */
export const isFirstTime = ({ lamps, game, dropped }: Been): boolean =>
  !dropped && !(game && isTouched(game)) && Object.values(lamps).every((list) => list.length === 0);

interface Builder extends Pick<Been, 'lamps' | 'game'> {
  /** The game that cannot go on here, as it lay in the save. */
  readonly stranded?: { readonly game: { readonly towers?: unknown } } | undefined;
}
/** Who has a lamp, or a tower in the game that was kept, knows how one builds. */
export const hasBuilt = ({ lamps, game, stranded }: Builder): boolean =>
  [game?.towers, stranded?.game.towers].some((towers) => Array.isArray(towers) && towers.length > 0) ||
  Object.values(lamps).some((list) => list.length > 0);

export interface Island {
  readonly level: Level;
  readonly lamps: readonly Lamp[];
  readonly isOpen: boolean;
  /** The one whose keep must be held before this one opens. */
  readonly opener: Level | undefined;
}

/**
 * All of them in their order. The first is open; each other one when the one before it was held, or it was itself. So
 * is the one whose game is under way, also when a level was put in before it meanwhile.
 */
export const islandsOf = (
  levels: readonly Level[],
  lamps: Lamps,
  game?: Pick<State, 'level' | 'phase' | 'wave' | 'towers'>,
): Island[] =>
  levels.map((level, i) => {
    const opener = levels[i - 1];
    const isOpen =
      !opener ||
      hasLamp(lamps, opener.id, 'held') ||
      hasLamp(lamps, level.id, 'held') ||
      (game?.level === level.id && isUnderWay(game));
    return { level, lamps: LAMPS.filter((lamp) => hasLamp(lamps, level.id, lamp)), isOpen, opener };
  });

export const nextAfter = (levels: readonly Level[], id: string): Level | undefined => {
  const at = levels.findIndex((level) => level.id === id);
  return at < 0 ? undefined : levels[at + 1];
};

/** Where one goes on: the first open island that was not held yet; nothing when all were. */
export const frontier = (levels: readonly Level[], lamps: Lamps): Level | undefined =>
  islandsOf(levels, lamps).find(({ isOpen, lamps: own }) => isOpen && !own.includes('held'))?.level;

/** What the one large button of the title does: go on with a game, begin a level, or play one once more. */
export interface Offer {
  readonly does: 'on' | 'play' | 'again';
  readonly level: Level;
}

export function offerOf(levels: readonly Level[], lamps: Lamps, here: Level, game: Been['game']): Offer {
  if (game && isUnderWay(game)) return { does: 'on', level: here };
  const next = frontier(levels, lamps);
  return next ? { does: 'play', level: next } : { does: 'again', level: here };
}
