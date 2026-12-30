// The crew of the page (bots/crew.ts): one worker for each core that is free, and what the Studio asks of them: how often
// each kind of machine wins a level, and how strong its enemies must be.
import { type Crew, crewOf, Dropped, type Hand } from '../../bots/crew.ts';
import type { Outcome, Who } from '../../bots/player.ts';
import { practise } from '../../bots/practice.ts';
import { strengthFor } from '../../bots/strength.ts';
import type { Level } from '../../rules/level.ts';
import { GAMES, KINDS, type Wins } from '../draft/finished.ts';
import type { Order } from './player.ts';

/** What came of the games of one kind. */
export interface Score {
  readonly wins: number;
  /** For each wave, how many games were lost in it. */
  readonly fellAt: readonly number[];
}
export type Scores = Readonly<{ [Kind in Who]: Score }>;
export const winsOf = ({ weak, ordinary, good }: Scores): Wins => ({
  weak: weak.wins,
  ordinary: ordinary.wins,
  good: good.wins,
});

export interface Playing {
  /** Every kind plays the level at its strength. `told` hears after each part how many games are over. */
  tryOut(level: Level, told: (played: number) => void): Promise<Scores>;
  /** The strength at which the ordinary one wins `wish` of 100, as the lab finds it. */
  search(level: Level, wish: number, told: (played: number) => void): Promise<number>;
  /** Whoever waits for games is told that they are dropped. */
  stop(): void;
}
export const isDropped = (error: unknown): boolean => error instanceof Dropped;

/** What the page itself and the rest of the machine need. */
const LEFT_FREE = 2;
const MOST_WORKERS = 12;
/** The games of a try-out: so many a kind, and what the good one tries before. */
const PRACTICE = 6;

export function createPlaying(cores = navigator.hardwareConcurrency): Playing {
  /** What is played now, for a worker that does not have it yet. */
  let now: Level | undefined;
  let crew: Crew | undefined;
  /** Counts what was asked. An older question asks for no more games once there is a newer one. */
  let question = 0;

  function hand(): Hand {
    const worker = new Worker(new URL('./player.ts', import.meta.url), { type: 'module' });
    let known: Level | undefined;
    return (job) =>
      new Promise((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<Outcome[]>) => resolve(data);
        worker.onerror = (event) => {
          // The crew gives it nothing more to do.
          worker.terminate();
          reject(new Error(event.message || 'a playing worker did not load'));
        };
        const level = now;
        if (!level) throw new Error('nothing to play');
        const order: Order = known === level ? { job } : { job, level };
        known = level;
        worker.postMessage(order);
      });
  }
  const stop = () => {
    question += 1;
    crew?.drop();
  };
  /** Only when someone first asks for games: most of the time one draws. */
  const crewFor = (level: Level): Crew => {
    now = level;
    // Whatever kept them all from working may be over: the server is there again, or there is memory.
    if (crew?.isLost()) crew = undefined;
    crew ??= crewOf(Array.from({ length: Math.min(MOST_WORKERS, Math.max(2, cores - LEFT_FREE)) }, hand));
    return crew;
  };
  /** Games for one question; `told` hears how many are over. */
  const counted = (level: Level, told: (played: number) => void) => {
    stop();
    const mine = question;
    const { play } = crewFor(level);
    let played = 0;
    return async (...[strength, who, games, rules]: [number, Who, number, Parameters<Crew['play']>[4]?]) => {
      const outcomes = await play(level.hash, strength, who, games, rules);
      if (mine !== question) throw new Dropped('another question was asked');
      played += games;
      told(played);
      return outcomes;
    };
  };

  return {
    async tryOut(level, told) {
      const play = counted(level, told);
      const scoreOf = (outcomes: readonly Outcome[]): Score => ({
        wins: outcomes.filter(({ won }) => won).length,
        fellAt: level.waves.map((_, i) => outcomes.filter(({ won, wave }) => !won && wave === i + 1).length),
      });
      const { strength } = level;
      // The good one has played this level before, as in the lab.
      const good = async () => {
        const lean = await practise(level, level.towers, (one) => play(strength, 'good', PRACTICE, { lean: one }));
        return play(strength, 'good', GAMES, { lean });
      };
      const all = await Promise.all(
        KINDS.map(async (who) => [who, scoreOf(await (who === 'good' ? good() : play(strength, who, GAMES)))] as const),
      );
      return Object.fromEntries(all) as Scores;
    },
    search(level, wish, told) {
      const play = counted(level, told);
      return strengthFor((strength, games) => play(strength, 'ordinary', games), wish);
    },
    stop,
  };
}
