// Sync in the page (packet K5b, B1): one engine per page, started when the device holds its profile on the server
// (rule 3) and stopped when it holds none, fed by the page's `online`, `visibilitychange` and `pagehide` events.
import { createApiClient } from '@toheplay/api-client';
import { findGame } from '../config.ts';
import type { BeforeInit } from '../host/before-init.ts';
import { deviceStore } from '../store/device.ts';
import { SyncEngine } from './engine.ts';
import { type EntryOptions, needsEntry, type PendingInvite, type PendingStore } from './entry.ts';
import { MemoryLocks } from './locks.ts';

/** The API on the page's own origin: only the hub calls it (ADR-0002, rule 3). */
export const api = createApiClient();

/** Web Locks, or the same guard inside the page without them (`tohe-sync`: shared for sync, exclusive to sign in). */
const locks = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : new MemoryLocks();

let engine: SyncEngine | undefined;

/** Starts sync for this page. Call once. */
export function startSync(): void {
  if (engine) return;
  const store = deviceStore();
  const created = new SyncEngine({
    store,
    api,
    locks,
    online: () => navigator.onLine,
    gameVersion: (gameId) => findGame(gameId)?.version,
  });
  engine = created;
  store.watchProfile((profile) => {
    if (profile && !needsEntry(profile)) created.start(profile.id);
    else created.stop();
  });
  addEventListener('online', () => created.onOnline());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') created.onHidden();
    else created.onVisible();
  });
  addEventListener('pagehide', () => created.onPageHide());
}

/** K5a's hook before `init`: the pull before play (save sync §7, rule 6). */
export const beforeInit: BeforeInit = (gameId) => engine?.beforeInit(gameId) ?? Promise.resolve();

const PENDING_KEY = 'tohe.signin.invite';

/**
 * The invite of a first sign-in, in this tab's `sessionStorage` while the browser is at the provider: it survives the
 * round trip, stays in this tab, and goes when the finish reads it (identity TH-39).
 */
const pending: PendingStore = {
  read() {
    try {
      const raw = sessionStorage.getItem(PENDING_KEY);
      if (raw === null) return undefined;
      const value = JSON.parse(raw) as Partial<PendingInvite>;
      return typeof value.code === 'string' && typeof value.username === 'string'
        ? { code: value.code, username: value.username }
        : undefined;
    } catch {
      return undefined;
    }
  },
  write(invite) {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(invite));
  },
  clear() {
    sessionStorage.removeItem(PENDING_KEY);
  },
};

/** What the entry screens need: the device's store, the API, the page's locks and the pending invite. */
export function entryOptions(): EntryOptions {
  return { store: deviceStore(), api, locks, pending };
}
