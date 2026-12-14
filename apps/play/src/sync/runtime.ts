// Sync in the page (packet K5b, B1): one engine per page, started when the device holds its profile on the server
// (rule 3) and stopped when it holds none, fed by the page's `online`, `visibilitychange` and `pagehide` events.
import { createApiClient } from '@toheplay/api-client';
import { findGame } from '../config.ts';
import type { BeforeInit } from '../host/before-init.ts';
import { deviceStore } from '../store/device.ts';
import { SyncEngine } from './engine.ts';
import { Entry, needsEntry } from './entry.ts';
import { MemoryLocks } from './locks.ts';

/** The API on the page's own origin: only the hub calls it (ADR-0002, rule 3). */
export const api = createApiClient();

/** Web Locks, or the same guard inside the page without them (`tohe-sync`: shared for sync, exclusive to redeem). */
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

/** A new entry flow for the `/play/join` page. */
export function newEntry(): Entry {
  return new Entry({ store: deviceStore(), api, locks });
}
