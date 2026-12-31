// Machines that play many games at once. Where they sit, in threads of Node (tools/crew.ts) or in workers of a page
// (studio/work/playing.ts), is not known here: this only hands out the games. A game depends on its level, its player and
// its seed alone, so it does not matter who plays it or when.
import type { Outcome, Rules, Who } from './player.ts';

/** Games with seeds that follow one another. */
export interface Job {
  /** The name of the level. */
  readonly id: string;
  readonly strength: number;
  readonly who: Who;
  readonly rules: Rules;
  readonly from: number;
  readonly count: number;
}

/** One machine: it plays a job at a time. */
export type Hand = (job: Job) => Promise<Outcome[]>;

export interface Crew {
  /** So many games with seeds that follow one another, from 0 on if nothing else is said. */
  play(id: string, strength: number, who: Who, games: number, rules?: Rules, first?: number): Promise<Outcome[]>;
  /** What nobody has begun is not played: whoever waits for it is told so by a `Dropped`. */
  drop(): void;
  /** Every machine has failed: nobody plays any more, and another crew is needed. */
  isLost(): boolean;
}

export class Dropped extends Error {}

/** So few that all are done at about the same time. */
const AT_ONCE = 5;

interface Waiting {
  readonly job: Job;
  readonly done: (played: Outcome[]) => void;
  readonly failed: (error: unknown) => void;
}

export function crewOf(hands: readonly Hand[]): Crew {
  const idle = [...hands];
  let waiting: Waiting[] = [];
  /** How many of them still work. */
  let left = hands.length;
  /** Why the last one went. */
  let last: unknown = new Error('a crew of nobody');

  async function work(hand: Hand, { job, done, failed }: Waiting): Promise<void> {
    try {
      done(await hand(job));
      idle.push(hand);
    } catch (error) {
      // One who failed gets nothing more to do; without anyone left, nobody waits for ever.
      failed(error);
      left -= 1;
      last = error;
    }
    next();
  }
  function giveUp(why: unknown): void {
    const dropped = waiting;
    waiting = [];
    for (const { failed } of dropped) failed(why);
  }
  function next(): void {
    if (left === 0) giveUp(last);
    while (idle.length > 0 && waiting.length > 0) void work(idle.pop() as Hand, waiting.shift() as Waiting);
  }

  return {
    async play(id, strength, who, games, rules = {}, first = 0) {
      const parts = Array.from({ length: Math.ceil(games / AT_ONCE) }, (_, i) => i * AT_ONCE).map(
        (from) =>
          new Promise<Outcome[]>((done, failed) => {
            const job = { id, strength, who, rules, from: first + from, count: Math.min(AT_ONCE, games - from) };
            waiting.push({ job, done, failed });
          }),
      );
      next();
      return (await Promise.all(parts)).flat();
    },
    drop: () => giveUp(new Dropped('these games are not played')),
    isLost: () => left === 0,
  };
}
