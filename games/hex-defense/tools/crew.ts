// The crew of the command line (bots/crew.ts): one thread of Node for each free core.
import { availableParallelism, loadavg } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { type Crew, crewOf, type Hand, type Job } from '../bots/crew.ts';
import { type Outcome, playerOf, SKILLS } from '../bots/player.ts';
import { FORMS } from '../content/forms.ts';
import { ENEMIES, LIGHT, TOWERS, type TowerKind } from '../content/units.ts';
import type { Level } from '../rules/level.ts';
import { tries, withTowers } from '../test/bench.ts';

export const TRIES = tries();

const ROLE = 'balance';

/**
 * Numbers to try without writing them down: `cannon.0.damage`, `rain.wait`, `oil.fire.damage`, `shell.armour`,
 * `light.dark`, `weak.blur`, with its value; and the one word there is, `owl.aim`.
 */
export type Tweak = Readonly<Record<string, number | string>>;

/** Puts them into the tables of this thread. A name that is not there is a slip, and stops the run. */
export function apply(tweak: Tweak): void {
  for (const [path, value] of Object.entries(tweak)) {
    const names = path.split('.');
    const last = names.pop() as string;
    const row = names.reduce<unknown>((at, name) => (at as Record<string, unknown> | undefined)?.[name], {
      ...TOWERS,
      ...FORMS,
      ...ENEMIES,
      ...SKILLS,
      light: LIGHT,
    });
    const old = (row as Record<string, unknown> | undefined)?.[last];
    if (typeof old !== 'number' && typeof old !== 'string') throw new Error(`nothing to try at ${path}`);
    if (typeof value !== typeof old || Number.isNaN(value)) throw new Error(`${path} needs a ${typeof old}`);
    (row as Record<string, number | string>)[last] = value;
  }
}

if (!isMainThread && workerData?.role === ROLE) {
  apply(workerData.tweak);
  const players = new Map<string, ReturnType<typeof playerOf>>();
  parentPort?.on('message', ({ id, strength, who, rules, from, count }: Job) => {
    const land = TRIES.find((one) => one.id === id)?.level as Level;
    const player = players.get(id) ?? playerOf(withTowers(land, workerData.open));
    players.set(id, player);
    parentPort?.postMessage(Array.from({ length: count }, (_, i) => player(who, from + i, { ...rules, strength })));
  });
}

/** A thread as one of the crew. */
const handOf =
  (worker: Worker): Hand =>
  (job) =>
    new Promise((done, failed) => {
      worker.once('error', failed);
      worker.once('message', (played: Outcome[]) => {
        worker.off('error', failed);
        done(played);
      });
      worker.postMessage(job);
    });

/** `open`: towers that may be built on every land, though it does not have them. */
export function hire(
  tweak: Tweak = {},
  open: readonly TowerKind[] = [],
): Crew & { readonly dismiss: () => Promise<void> } {
  // What others on this machine are using is left to them.
  const free = Math.floor(availableParallelism() - (loadavg()[0] ?? 0)) - 2;
  const workers = Array.from(
    { length: Math.max(4, free) },
    () => new Worker(new URL(import.meta.url), { workerData: { role: ROLE, tweak, open } }),
  );
  return {
    ...crewOf(workers.map(handOf)),
    dismiss: async () => {
      await Promise.all(workers.map((worker) => worker.terminate()));
    },
  };
}
