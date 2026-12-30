// Machines on the level one works on (work/playing.ts): they play it when they are asked to, or look for its strength
// and then play it with that. Any change of the level ends what they do, for they would play another one.
import type { Level } from '../rules/level.ts';
import { type Document, nameWithoutStrength, wishOf } from './draft/document.ts';
import type { Wins } from './draft/finished.ts';
import type { Machines } from './panels/model.ts';
import { createPlaying, isDropped, type Scores, winsOf } from './work/playing.ts';

export interface TrialOf {
  now(): Document;
  /** The level as it is now, if it is whole and drawn. */
  level(): Level | undefined;
  setStrength(strength: number): void;
  /** Every kind has played the level of this name by content. */
  played(hash: string, wins: Wins): void;
  failed(error: unknown): void;
  show(): void;
}

export interface Trial {
  readonly busy: Machines['busy'];
  /** What came of the last games, if they were of this level. */
  scoresOf(hash: string | undefined): Scores | undefined;
  /** The strength of the level is the one that a search found for this very level and wish, since the page is open. */
  isFound(document: Document): boolean;
  tryOut(): Promise<void>;
  search(): Promise<void>;
  stop(): void;
  /** The level is changed: what is played is of no use any more. */
  drop(): void;
  /** The level is drawn anew. */
  drawn(): void;
}

export function createTrial(of: TrialOf): Trial {
  const playing = createPlaying();
  let busy: Machines['busy'];
  let last: { readonly hash: string; readonly scores: Scores } | undefined;
  /** What each search found, by all of the level but its strength. */
  const found = new Map<string, number>();
  /** A search is over, and the level it found is still to be drawn. */
  let waits = false;

  async function ask<T>(
    what: 'try' | 'search',
    work: (told: (played: number) => void) => Promise<T>,
  ): Promise<T | undefined> {
    const tell = (played: number) => {
      busy = { what, played };
      of.show();
    };
    tell(0);
    try {
      return await work(tell);
    } catch (error) {
      if (!isDropped(error)) of.failed(error);
      return undefined;
    } finally {
      busy = undefined;
      of.show();
    }
  }
  async function tryOut(): Promise<void> {
    waits = false;
    const level = of.level();
    if (!level || busy) return;
    const scores = await ask('try', (told) => playing.tryOut(level, told));
    if (!scores) return;
    last = { hash: level.hash, scores };
    of.played(level.hash, winsOf(scores));
  }

  return {
    get busy() {
      return busy;
    },
    scoresOf: (hash) => (last && last.hash === hash ? last.scores : undefined),
    isFound: (document) => found.get(nameWithoutStrength(document)) === document.play.strength,
    tryOut,
    async search() {
      const level = of.level();
      if (!level || busy) return;
      const document = of.now();
      const strength = await ask('search', (told) => playing.search(level, wishOf(document), told));
      if (strength === undefined) return;
      found.set(nameWithoutStrength(document), strength);
      if (strength !== level.strength) of.setStrength(strength);
      waits = true;
      // It had this strength already.
      if (of.level()) await tryOut();
    },
    stop: playing.stop,
    drop() {
      waits = false;
      if (busy) playing.stop();
    },
    drawn() {
      if (waits && of.level()) void tryOut();
    },
  };
}
