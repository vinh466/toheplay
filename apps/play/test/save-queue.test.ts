import type { JsonValue } from '@toheplay/contract';
import { describe, expect, it } from 'vitest';
import { SaveQueue } from '../src/host/save-queue.ts';
import { settle } from './support.ts';

/** A queue whose writes finish only when the test says so. */
function controlled() {
  const writes: { data: JsonValue; finish: (ok: boolean) => void }[] = [];
  const answers: [string, boolean][] = [];
  const queue = new SaveQueue(
    (data) =>
      new Promise<void>((resolve, reject) => {
        writes.push({ data, finish: (ok) => (ok ? resolve() : reject(new Error('disk full'))) });
      }),
    (requestId, ok) => answers.push([requestId, ok]),
  );
  return { queue, writes, answers };
}

describe('the save queue (L7, flood control)', () => {
  it('writes one save at a time', async () => {
    const { queue, writes, answers } = controlled();
    queue.push({ requestId: '1', data: 1 });
    queue.push({ requestId: '2', data: 2 });
    expect(writes.map((w) => w.data)).toEqual([1]);
    writes[0]?.finish(true);
    await settle(5);
    expect(writes.map((w) => w.data)).toEqual([1, 2]);
    expect(answers).toEqual([['1', true]]);
  });

  it('replaces a waiting save with a newer one, and answers the replaced ones once the newer is stored', async () => {
    const { queue, writes, answers } = controlled();
    for (let i = 1; i <= 5; i++) queue.push({ requestId: String(i), data: i });
    writes[0]?.finish(true);
    await settle(5);
    expect(writes.map((w) => w.data)).toEqual([1, 5]);
    expect(answers).toEqual([['1', true]]);
    writes[1]?.finish(true);
    await settle(5);
    expect(answers).toEqual([
      ['1', true],
      ['2', true],
      ['3', true],
      ['4', true],
      ['5', true],
    ]);
  });

  it('answers the replaced saves with the outcome of the one that replaced them', async () => {
    const { queue, writes, answers } = controlled();
    queue.push({ requestId: '1', data: 1 });
    queue.push({ requestId: '2', data: 2 });
    queue.push({ requestId: '3', data: 3 });
    writes[0]?.finish(true);
    await settle(5);
    writes[1]?.finish(false);
    await settle(5);
    expect(answers).toEqual([
      ['1', true],
      ['2', false],
      ['3', false],
    ]);
  });

  it('is drained once nothing is written or waits', async () => {
    const { queue, writes } = controlled();
    await queue.drained();
    queue.push({ requestId: '1', data: 1 });
    queue.push({ requestId: '2', data: 2 });
    let drained = false;
    void queue.drained().then(() => {
      drained = true;
    });
    writes[0]?.finish(true);
    await settle(5);
    expect(drained).toBe(false);
    writes[1]?.finish(true);
    await settle(5);
    expect(drained).toBe(true);
  });
});
