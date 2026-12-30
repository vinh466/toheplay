// When a level is finished: the checks find nothing, machines have played it, and its maker has won it. What was played
// is tied to the level's name by content and to the version of the rules, so any change that changes a game voids it by
// itself, and undoing the change brings it back.
//
// The proof goes into the level's file as `draft.tried`, beside the sketch and outside the name by content. Nothing in it
// says who or when: the repository is public. Only the Studio and the tests read it.
import type { Who } from '../../bots/player.ts';
import { AS_WISHED, NEARLY_ALWAYS } from '../../bots/targets.ts';
import { RULES } from '../../rules/level.ts';
import { isRecord } from '../../rules/read.ts';

/** How often each kind of machine plays. */
export const GAMES = 50;
export type Wins = Readonly<Record<Who, number>>;

export interface Tried {
  /** What was played: the level's name by content, and the rules. */
  readonly hash: string;
  readonly rules: number;
  /** Of how many games, and how many of them each kind of machine won; not there until they have played. */
  readonly games: typeof GAMES;
  readonly wins?: Wins;
  /** Its maker won it. */
  readonly won: boolean;
}

export const KINDS: readonly Who[] = ['weak', 'ordinary', 'good'];

/** Reads it from a file. What is not whole is as good as not there. */
export function readTried(raw: unknown): Tried | undefined {
  if (!isRecord(raw)) return undefined;
  const { hash, rules, games, wins, won, ...others } = raw;
  if (Object.keys(others).length > 0) return undefined;
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return undefined;
  if (!Number.isSafeInteger(rules) || games !== GAMES || typeof won !== 'boolean') return undefined;
  if (wins === undefined) return { hash, rules: rules as number, games, won };
  const isCount = (count: unknown) =>
    Number.isSafeInteger(count) && (count as number) >= 0 && (count as number) <= GAMES;
  if (!isRecord(wins) || Object.keys(wins).length !== KINDS.length || !KINDS.every((who) => isCount(wins[who]))) {
    return undefined;
  }
  return { hash, rules: rules as number, games, wins: wins as unknown as Wins, won };
}

/** What was tried of this very level under these very rules. */
export const triedFor = (tried: Tried | undefined, hash: string | undefined): Tried | undefined =>
  tried && tried.hash === hash && tried.rules === RULES ? tried : undefined;

/** Something was tried: what is known of the same level stays, what is known of another goes. */
export const nowTried = (
  before: Tried | undefined,
  hash: string,
  what: { readonly wins: Wins } | { readonly won: true },
): Tried => ({ ...(triedFor(before, hash) ?? { hash, rules: RULES, games: GAMES, won: false }), ...what });

/** The three things a level needs, and which of them it has. */
export interface Finished {
  readonly isSound: boolean;
  readonly isPlayed: boolean;
  readonly isWon: boolean;
}
/** `hash`: the name by content of the level as it is now; nothing while the checks find something. */
export function finishedAs(hash: string | undefined, tried: Tried | undefined): Finished {
  const known = hash === undefined ? undefined : triedFor(tried, hash);
  return { isSound: hash !== undefined, isPlayed: known?.wins !== undefined, isWon: known?.won === true };
}
/** Whether a level's file says that it was won as it is, under the rules of now. */
export const isWonAsItIs = (file: unknown): boolean =>
  isRecord(file) &&
  isRecord(file.draft) &&
  typeof file.hash === 'string' &&
  finishedAs(file.hash, readTried(file.draft.tried)).isWon;
export const isFinished = ({ isSound, isPlayed, isWon }: Finished): boolean => isSound && isPlayed && isWon;

/** What of the balance is not met (docs/product/games/hex-defense.md, Balance), as far as these games tell. */
export type Miss = 'ordinary-too-rarely' | 'ordinary-too-often' | 'good-loses' | 'out-of-order';
export function missesOf(wins: Wins, wish: number): Miss[] {
  const of = (who: Who) => (100 * wins[who]) / GAMES;
  const misses: Miss[] = [];
  if (of('ordinary') < wish - AS_WISHED) misses.push('ordinary-too-rarely');
  if (of('ordinary') > wish + AS_WISHED) misses.push('ordinary-too-often');
  if (of('good') < NEARLY_ALWAYS) misses.push('good-loses');
  if (wins.good < wins.ordinary || wins.ordinary < wins.weak) misses.push('out-of-order');
  return misses;
}
