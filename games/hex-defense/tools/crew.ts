// Machines that play many games at once, one worker for each free core. A game depends on its level, its player and its
// seed alone, so it does not matter which worker plays it or when.
import { availableParallelism, loadavg } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { type Outcome, playerOf, type Rules, SKILLS, type Who } from '../bots/player.ts';
import { ENEMIES, LIGHT, TOWERS } from '../content/units.ts';
import type { Level } from '../rules/level.ts';
import { tries } from '../test/bench.ts';

export const TRIES = tries();

interface Job {
  readonly id: string;
  readonly strength: number;
  readonly who: Who;
  readonly rules: Rules;
  readonly from: number;
  readonly count: number;
}

const ROLE = 'balance';
const AT_ONCE = 5;

/** Numbers to try without writing them down: `cannon.0.damage`, `shell.armour`, `light.dark`, `weak.blur`, with its value. */
export type Tweak = Readonly<Record<string, number>>;

/** Puts them into the tables of this thread. A name that is not there is a slip, and stops the run. */
export function apply(tweak: Tweak): void {
  for (const [path, value] of Object.entries(tweak)) {
    const names = path.split('.');
    const last = names.pop() as string;
    const row = names.reduce<unknown>((at, name) => (at as Record<string, unknown> | undefined)?.[name], {
      ...TOWERS,
      ...ENEMIES,
      ...SKILLS,
      light: LIGHT,
    });
    if (typeof (row as Record<string, unknown> | undefined)?.[last] !== 'number') throw new Error(`no number ${path}`);
    if (!Number.isFinite(value)) throw new Error(`${path} needs a number`);
    (row as Record<string, number>)[last] = value;
  }
}

if (!isMainThread && workerData?.role === ROLE) {
  apply(workerData.tweak);
  const players = new Map<string, ReturnType<typeof playerOf>>();
  parentPort?.on('message', ({ id, strength, who, rules, from, count }: Job) => {
    const player = players.get(id) ?? playerOf(TRIES.find((one) => one.id === id)?.level as Level);
    players.set(id, player);
    parentPort?.postMessage(Array.from({ length: count }, (_, i) => player(who, from + i, { ...rules, strength })));
  });
}

export interface Crew {
  /** Games with the seeds from 0 on. */
  readonly play: (id: string, strength: number, who: Who, games: number, rules?: Rules) => Promise<Outcome[]>;
  readonly dismiss: () => Promise<void>;
}

export function hire(tweak: Tweak = {}): Crew {
  // What others on this machine are using is left to them.
  const free = Math.floor(availableParallelism() - (loadavg()[0] ?? 0)) - 2;
  const size = Math.max(4, free);
  const workers = Array.from(
    { length: size },
    () => new Worker(new URL(import.meta.url), { workerData: { role: ROLE, tweak } }),
  );
  const idle = [...workers];
  const waiting: { job: Job; done: (played: Outcome[]) => void; failed: (error: unknown) => void }[] = [];
  const next = () => {
    while (idle.length > 0 && waiting.length > 0) {
      const worker = idle.pop() as Worker;
      const { job, done, failed } = waiting.shift() as (typeof waiting)[number];
      worker.once('error', failed);
      worker.once('message', (played: Outcome[]) => {
        worker.off('error', failed);
        idle.push(worker);
        done(played);
        next();
      });
      worker.postMessage(job);
    }
  };
  return {
    async play(id, strength, who, games, rules = {}) {
      const parts = Array.from({ length: Math.ceil(games / AT_ONCE) }, (_, i) => i * AT_ONCE).map(
        (from) =>
          new Promise<Outcome[]>((done, failed) => {
            const job = { id, strength, who, rules, from, count: Math.min(AT_ONCE, games - from) };
            waiting.push({ job, done, failed });
          }),
      );
      next();
      return (await Promise.all(parts)).flat();
    },
    dismiss: async () => {
      await Promise.all(workers.map((worker) => worker.terminate()));
    },
  };
}
