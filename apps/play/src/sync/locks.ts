// The Web Locks sync takes (packet K5b, B1): `tohe-sync` for a redemption or a pull pass, taken per pass and released
// after it, and `tohe-push:<profileId>:<gameId>` for a push (save sync §7, rule 4). Without `navigator.locks` the work
// runs unlocked `[A]`; rule 2 and the server's compare-and-set still guard the data.
import type { LockManagerLike } from '../host/lock.ts';

export const SYNC_LOCK = 'tohe-sync';

export function pushLockName(profileId: string, gameId: string): string {
  return `tohe-push:${profileId}:${gameId}`;
}

/** Runs `work` while holding the exclusive lock `name`, waiting for it in the queue. */
export async function withLock<T>(
  locks: LockManagerLike | undefined,
  name: string,
  work: () => Promise<T>,
): Promise<T> {
  if (!locks) return work();
  let result: T | undefined;
  await locks.request(name, {}, async () => {
    result = await work();
  });
  return result as T;
}
