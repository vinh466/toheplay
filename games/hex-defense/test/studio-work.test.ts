// The Studio's workers, away from any browser: only the newest drawing waits; a crew that is lost is made anew; what a
// search found is known again; and the strength it finds is the lab's.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crewOf } from '../bots/crew.ts';
import { type Outcome, playerOf } from '../bots/player.ts';
import { strengthFor } from '../bots/strength.ts';
import { FILES } from '../content/files.ts';
import { readLevel } from '../rules/level.ts';
import { type Document, open, withPlay, withSketch } from '../studio/draft/document.ts';
import { createTrial } from '../studio/trial.ts';
import { latest } from '../studio/work/latest.ts';
import type { Order } from '../studio/work/player.ts';
import { createPlaying } from '../studio/work/playing.ts';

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

describe('machines that play in the page', () => {
  /** Stands in for the browser's workers. They win up to a strength of 60, or they do not even load. */
  const workers = { made: 0, isBroken: false };
  class FakeWorker {
    onmessage: ((event: { data: Outcome[] }) => void) | undefined;
    onerror: ((event: { message: string }) => void) | undefined;
    constructor() {
      workers.made += 1;
    }
    terminate(): void {}
    postMessage({ job }: Order): void {
      const outcome: Outcome = {
        won: job.strength <= 60,
        wave: 1,
        livesLost: 0,
        steps: 1,
        spent: {} as never,
        isBossThrough: false,
      };
      queueMicrotask(() => {
        if (workers.isBroken) this.onerror?.({ message: '' });
        else this.onmessage?.({ data: Array.from({ length: job.count }, () => outcome) });
      });
    }
  }
  beforeEach(() => {
    Object.assign(workers, { made: 0, isBroken: false });
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const opened = open(FILES[0]);
  const { level: first } = readLevel(FILES[0]);
  if ('trouble' in opened || !first) throw new Error('no level');

  it('are hired anew when all of them have failed', async () => {
    const playing = createPlaying(4);
    workers.isBroken = true;
    await expect(playing.tryOut(first, () => {})).rejects.toThrow('did not load');
    expect(workers.made).toBe(2);
    await expect(
      playing.tryOut(first, () => {}),
      'still so',
    ).rejects.toThrow('did not load');
    workers.isBroken = false;
    const { ordinary } = await playing.tryOut(first, () => {});
    expect(ordinary.wins).toBe(50);
    expect(workers.made).toBe(6);
    await playing.tryOut(first, () => {});
    expect(workers.made, 'and those who work stay').toBe(6);
  });

  it('know again what a search found for this very level, and for no other', async () => {
    let document: Document = opened.document;
    const trial = createTrial({
      now: () => document,
      level: () => ({ ...first, strength: document.play.strength }),
      setStrength: (strength) => {
        document = withPlay(document, { strength });
      },
      played: () => {},
      failed: (error) => {
        throw error;
      },
      show: () => {},
    });
    expect(trial.isFound(document), 'nobody has searched').toBe(false);
    await trial.search();
    const { strength } = document.play;
    expect(strength).toBeGreaterThan(55);
    expect(trial.isFound(document)).toBe(true);
    expect(trial.isFound({ ...document, id: 'another-name' })).toBe(true);
    expect(trial.isFound(withPlay(document, { strength: strength + 1 }))).toBe(false);
    expect(trial.isFound(withPlay(document, { gold: 7 }))).toBe(false);
    expect(trial.isFound(withSketch(document, { wish: 11 })), 'another wish asks for another strength').toBe(false);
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
