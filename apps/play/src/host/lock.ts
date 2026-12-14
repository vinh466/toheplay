// One session per profile and game on the device (save sync §7; packet K5a, H7): the Web Lock
// `tohe-session:<profileId>:<gameId>`, held until the player leaves the route, across restarts. While another tab
// holds it, this tab waits in the lock's queue and says so.

export type LockMode = 'exclusive' | 'shared';

/** The part of `navigator.locks` the hub uses. */
export interface LockManagerLike {
  request(
    name: string,
    options: { ifAvailable?: boolean; mode?: LockMode; signal?: AbortSignal },
    callback: (lock: unknown) => Promise<void> | void,
  ): Promise<unknown>;
}

export function sessionLockName(profileId: string, gameId: string): string {
  return `tohe-session:${profileId}:${gameId}`;
}

export interface HeldLock {
  /** Resolves `true` when the lock is held, `false` when it was released before it was granted. */
  readonly granted: Promise<boolean>;
  /** Releases the lock, or drops the request from the queue. */
  release(): void;
}

/**
 * Asks for the lock `name`. When another tab holds it, calls `onWaiting` once and waits in the queue. Without
 * `navigator.locks` the lock is granted at once: rule 2 still guards the record.
 */
export function acquireLock(locks: LockManagerLike | undefined, name: string, onWaiting: () => void): HeldLock {
  if (!locks) return { granted: Promise.resolve(true), release: () => {} };
  const abort = new AbortController();
  let released = false;
  let free: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    free = resolve;
  });
  let settle: (granted: boolean) => void = () => {};
  const granted = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  const hold = async () => {
    if (released) return;
    settle(true);
    await held;
  };
  locks
    .request(name, { ifAvailable: true }, async (lock) => {
      if (lock) return hold();
      if (released) return;
      onWaiting();
      locks.request(name, { signal: abort.signal }, hold).catch(() => settle(false));
    })
    .catch(() => settle(false));
  return {
    granted,
    release() {
      released = true;
      settle(false);
      abort.abort();
      free();
    },
  };
}
