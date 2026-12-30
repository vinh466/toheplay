// The Studio's queues, away from any browser: only the newest drawing waits; and the strength it finds is the lab's.
import { describe, expect, it } from 'vitest';
import { crewOf } from '../bots/crew.ts';
import { playerOf } from '../bots/player.ts';
import { strengthFor } from '../bots/strength.ts';
import { FILES } from '../content/files.ts';
import { readLevel } from '../rules/level.ts';
import { latest } from '../studio/work/latest.ts';

describe('the drawing queue', () => {
  it('draws one at a time, and of those that wait only the newest', async () => {
    const ends: (() => void)[] = [];
    const begun: number[] = [];
    const done: [number, number][] = [];
    const queue = latest<number, number>(
      (wish) => {
        begun.push(wish);
        return new Promise((resolve) => ends.push(() => resolve(wish * 10)));
      },
      (result, wish) => done.push([result, wish]),
      () => {},
    );
    const turn = () => new Promise((resolve) => setTimeout(resolve));
    for (const wish of [1, 2, 3]) queue.ask(wish);
    expect([begun, queue.isBusy]).toEqual([[1], true]);
    ends[0]?.();
    await turn();
    expect([begun, done]).toEqual([[1, 3], [[10, 1]]]);
    ends[1]?.();
    await turn();
    expect(done).toEqual([
      [10, 1],
      [30, 3],
    ]);
    expect(queue.isBusy).toBe(false);
    queue.ask(4);
    expect(begun).toEqual([1, 3, 4]);
  });

  it('goes on after one that failed', async () => {
    const seen: unknown[] = [];
    const queue = latest<number, number>(
      (wish) => (wish === 1 ? Promise.reject(new Error('no')) : Promise.resolve(wish)),
      (result) => seen.push(result),
      (error) => seen.push(String(error)),
    );
    queue.ask(1);
    queue.ask(2);
    await new Promise((resolve) => setTimeout(resolve));
    expect(seen).toEqual(['Error: no', 2]);
  });
});

it('the strength found through a crew is the one that the lab wrote into the first level', async () => {
  const [file] = FILES;
  const { level } = readLevel(file);
  if (!level || !file) throw new Error('no level');
  const player = playerOf(level);
  const { play } = crewOf([
    ({ who, strength, rules, from, count }) =>
      Promise.resolve(Array.from({ length: count }, (_, i) => player(who, from + i, { ...rules, strength }))),
  ]);
  const found = await strengthFor((strength, games) => play('first', strength, 'ordinary', games), file.draft.wish);
  expect(found).toBe(level.strength);
}, 60_000);
