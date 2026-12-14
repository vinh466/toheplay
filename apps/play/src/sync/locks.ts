// The Web Locks sync takes (packet K5b, B1; review round 2, M2):
// - `tohe-sync`: every request the sync engine makes holds it **shared**; a redemption holds it **exclusive**, from its
//   request to the profile it writes. So a redemption is the only request in flight on the device while it runs, across
//   tabs, and no answer to the old profile can land a cookie after the new one.
// - `tohe-push:<profileId>:<gameId>`: one push at a time (save sync §7, rule 4).
// Without `navigator.locks`, the page uses `MemoryLocks`: the same guard inside the tab `[A]`; rule 2 and the server's
// compare-and-set still guard the data across tabs.
import type { LockManagerLike, LockMode } from '../host/lock.ts';

export const SYNC_LOCK = 'tohe-sync';

export function pushLockName(profileId: string, gameId: string): string {
  return `tohe-push:${profileId}:${gameId}`;
}

/** Runs `work` while holding the lock `name` (exclusive unless `mode` says shared), waiting for it in the queue. */
export async function withLock<T>(
  locks: LockManagerLike | undefined,
  name: string,
  work: () => Promise<T>,
  mode: LockMode = 'exclusive',
): Promise<T> {
  if (!locks) return work();
  let result: T | undefined;
  await locks.request(name, { mode }, async () => {
    result = await work();
  });
  return result as T;
}

interface Waiter {
  readonly mode: LockMode;
  readonly grant: () => void;
}

/**
 * Web Locks inside one page, for a browser without `navigator.locks`: exclusive and shared modes, granted in the
 * order asked, as the Web Locks API does (a shared request waits behind an exclusive one queued before it).
 */
export class MemoryLocks implements LockManagerLike {
  private readonly held = new Map<string, { mode: LockMode; count: number }>();
  private readonly queues = new Map<string, Waiter[]>();

  async request(
    name: string,
    options: { ifAvailable?: boolean; mode?: LockMode; signal?: AbortSignal },
    callback: (lock: unknown) => Promise<void> | void,
  ): Promise<unknown> {
    const mode = options.mode ?? 'exclusive';
    const queue = this.queues.get(name) ?? [];
    this.queues.set(name, queue);
    if (options.ifAvailable && (queue.length > 0 || !this.grantable(name, mode))) return callback(null);
    await new Promise<void>((grant) => {
      queue.push({ mode, grant });
      this.next(name);
    });
    try {
      return await callback({ name, mode });
    } finally {
      const holder = this.held.get(name);
      if (holder && --holder.count === 0) this.held.delete(name);
      this.next(name);
    }
  }

  private grantable(name: string, mode: LockMode): boolean {
    const holder = this.held.get(name);
    return !holder || (mode === 'shared' && holder.mode === 'shared');
  }

  private next(name: string): void {
    const queue = this.queues.get(name) ?? [];
    while (queue.length > 0) {
      const first = queue[0] as Waiter;
      if (!this.grantable(name, first.mode)) return;
      queue.shift();
      const holder = this.held.get(name);
      if (holder) holder.count++;
      else this.held.set(name, { mode: first.mode, count: 1 });
      first.grant();
    }
  }
}
