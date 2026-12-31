// The device store on IndexedDB, through Dexie (packet K5a, H10; ADR-0006). One database, `tohe-play`, version 1.
// A new key or index is a new Dexie version with an upgrade function, never an edit of version 1; fields that are
// not indexed need no new version.
import type { JsonValue } from '@toheplay/contract';
import { Dexie, liveQuery, type Table } from 'dexie';
import {
  MAX_SET_ASIDE,
  type Profile,
  type SaveRecord,
  type SetAsideReason,
  type SetAsideSave,
  type StoreTransaction,
  type SyncStore,
  type Watched,
  type WriteOutcome,
  type WriteSaveInput,
} from './types.ts';
import { writeUnderRule2 } from './write-save.ts';

/** A `meta` entry. The only key so far is `profile`. */
export interface MetaEntry {
  readonly key: string;
  readonly value: unknown;
}

export const DATABASE_NAME = 'tohe-play';

/** Every key of one profile: [profileId, minKey] to [profileId, maxKey]. */
const ofProfile = (profileId: string) => [
  [profileId, Dexie.minKey],
  [profileId, Dexie.maxKey],
];

export class PlayDatabase extends Dexie {
  records!: Table<SaveRecord, [string, string]>;
  setAside!: Table<SetAsideSave, number>;
  meta!: Table<MetaEntry, string>;

  constructor(name = DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      records: '[profileId+gameId], unpushed',
      setAside: '++id, [profileId+gameId]',
      meta: 'key',
    });
  }
}

function isProfile(value: unknown): value is Profile {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === 'string' && (p.server === 'local' || p.server === 'created');
}

/**
 * Each transaction below is given an `async` function, also where a plain one that returns the promise would do for
 * TypeScript: only for such a one does Dexie stay in the transaction over an `await` that comes after another function's.
 * Otherwise the rest runs outside, each write for itself, and the whole then fails as committed too early.
 */
export class DexieStore implements SyncStore {
  readonly db: PlayDatabase;

  constructor(db: PlayDatabase = new PlayDatabase()) {
    this.db = db;
  }

  async profile(): Promise<Profile | undefined> {
    const value = (await this.db.meta.get('profile'))?.value;
    return isProfile(value) ? value : undefined;
  }

  ensureProfile(): Promise<Profile> {
    return this.db.transaction('rw', this.db.meta, async () => {
      const value = (await this.db.meta.get('profile'))?.value;
      if (isProfile(value)) return value;
      const profile: Profile = { id: crypto.randomUUID(), username: null, server: 'local' };
      await this.db.meta.put({ key: 'profile', value: profile });
      return profile;
    });
  }

  record(profileId: string, gameId: string): Promise<SaveRecord | undefined> {
    return this.db.records.get([profileId, gameId]);
  }

  writeSave(input: WriteSaveInput): Promise<WriteOutcome> {
    const { db } = this;
    return db.transaction('rw', db.records, db.setAside, async () =>
      writeUnderRule2(
        {
          get: () => db.records.get([input.profileId, input.gameId]),
          put: (record) => db.records.put(record),
          setAside: (data, reason) => this.keepAside(input.profileId, input.gameId, data, reason),
        },
        input,
        Date.now(),
      ),
    );
  }

  setAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): Promise<void> {
    return this.db.transaction('rw', this.db.setAside, async () => this.keepAside(profileId, gameId, data, reason));
  }

  setAsideSaves(profileId: string, gameId: string): Promise<SetAsideSave[]> {
    return this.db.setAside.where('[profileId+gameId]').equals([profileId, gameId]).sortBy('id');
  }

  watch(profileId: string, gameId: string, listener: (state: Watched) => void): () => void {
    // liveQuery sees every Dexie write to these tables, from this tab and from others.
    const subscription = liveQuery(async (): Promise<Watched> => {
      const record = await this.db.records.get([profileId, gameId]);
      const value = (await this.db.meta.get('profile'))?.value;
      return { recordVersion: record?.version, profileId: isProfile(value) ? value.id : undefined };
    }).subscribe({
      next: listener,
      error: (error: unknown) => console.error('play: watching the record failed', error),
    });
    return () => subscription.unsubscribe();
  }

  transaction<T>(body: (tx: StoreTransaction) => Promise<T>): Promise<T> {
    const { db } = this;
    const tx: StoreTransaction = {
      record: (profileId, gameId) => db.records.get([profileId, gameId]),
      put: async (record) => {
        await db.records.put(record);
      },
      remove: (profileId, gameId) => db.records.delete([profileId, gameId]),
      records: (profileId) => this.recordsOf(profileId),
      setAside: (profileId, gameId, data, reason) => this.keepAside(profileId, gameId, data, reason),
      removeSetAside: async (profileId) => {
        const [lower, upper] = ofProfile(profileId);
        await db.setAside.where('[profileId+gameId]').between(lower, upper, true, true).delete();
      },
      profile: async () => {
        const value = (await db.meta.get('profile'))?.value;
        return isProfile(value) ? value : undefined;
      },
      setProfile: async (profile) => {
        if (profile) await db.meta.put({ key: 'profile', value: profile });
        else await db.meta.delete('profile');
      },
    };
    return db.transaction('rw', db.records, db.setAside, db.meta, async () => body(tx));
  }

  watchUnpushed(listener: (records: SaveRecord[]) => void): () => void {
    // The `unpushed` index; liveQuery sees writes from every tab (packet K5b, B1).
    const subscription = liveQuery(() => this.db.records.where('unpushed').equals(1).toArray()).subscribe({
      next: listener,
      error: (error: unknown) => console.error('play: watching unpushed saves failed', error),
    });
    return () => subscription.unsubscribe();
  }

  private recordsOf(profileId: string): Promise<SaveRecord[]> {
    const [lower, upper] = ofProfile(profileId);
    return this.db.records.where('[profileId+gameId]').between(lower, upper, true, true).toArray();
  }

  watchRecords(profileId: string, listener: (records: SaveRecord[]) => void): () => void {
    const subscription = liveQuery(() => this.recordsOf(profileId)).subscribe({
      next: listener,
      error: (error: unknown) => {
        console.error('play: watching the saves failed', error);
        listener([]);
      },
    });
    return () => subscription.unsubscribe();
  }

  watchProfile(listener: (profile: Profile | undefined) => void): () => void {
    const subscription = liveQuery(() => this.profile()).subscribe({
      next: listener,
      error: (error: unknown) => console.error('play: watching the profile failed', error),
    });
    return () => subscription.unsubscribe();
  }

  /** Inside a transaction on `setAside`: adds the save and drops the oldest beyond `MAX_SET_ASIDE`. */
  private async keepAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): Promise<void> {
    const table = this.db.setAside;
    await table.add({ profileId, gameId, data, keptAt: Date.now(), reason });
    const ids = (await table.where('[profileId+gameId]').equals([profileId, gameId]).primaryKeys()).sort(
      (a, b) => a - b,
    );
    const drop = ids.slice(0, Math.max(0, ids.length - MAX_SET_ASIDE));
    if (drop.length > 0) await table.bulkDelete(drop);
  }
}
