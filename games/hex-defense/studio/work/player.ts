// One of the workers that play. It is given a level once, by its name, and then plays as many games of it as asked.
import type { Job } from '../../bots/crew.ts';
import { playerOf } from '../../bots/player.ts';
import type { Level } from '../../rules/level.ts';

export interface Order {
  readonly job: Job;
  /** The level, if this worker does not have it yet. The one before it is forgotten. */
  readonly level?: Level;
}

let play: ReturnType<typeof playerOf> | undefined;

addEventListener('message', ({ data: { job, level } }: MessageEvent<Order>) => {
  if (level) play = playerOf(level);
  const { who, strength, rules, from, count } = job;
  if (!play) throw new Error(`no level ${job.id}`);
  const player = play;
  postMessage(Array.from({ length: count }, (_, i) => player(who, from + i, { ...rules, strength })));
});
