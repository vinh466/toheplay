// The device store on IndexedDB, through Dexie (packet K5a, H10; ADR-0006). One database, `tohe-play`, version 1.
// A new key or index is a new Dexie version with an upgrade function, never an edit of version 1; fields that are
// not indexed need no new version.
import type { JsonValue } from '@toheplay/contract';
import { Dexie, liveQuery, type Table } from 'dexie';
import {
  type DeviceStore,
  MAX_SET_ASIDE,
  type Profile,
  type SaveRecord,
  type SetAsideReason,
  type SetAsideSave,
  type Watched,
  type WriteOutcome,
  type WriteSaveInput,
} from './types.ts';

/** A `meta` entry. The only key so far is `profile`. */
export interface MetaEntry {
  readonly key: string;
  readonly value: unknown;
}

export const DATABASE_NAME = 'tohe-play';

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

export class DexieStore implements DeviceStore {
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
    return db.transaction('rw', db.records, db.setAside, async (): Promise<WriteOutcome> => {
      const current = await db.records.get([input.profileId, input.gameId]);
      if ((current?.version ?? 0) !== input.seenVersion) {
        await this.keepAside(input.profileId, input.gameId, input.data, 'stale-session');
        return { kind: 'set-aside' };
      }
      const version = (current?.version ?? 0) + 1;
      await db.records.put({
        profileId: input.profileId,
        gameId: input.gameId,
        data: input.data,
        base: current?.base ?? null,
        unpushed: 1,
        version,
        bytes: input.bytes,
        updatedAt: Date.now(),
      });
      input.onWriting(version);
      return { kind: 'written', version };
    });
  }

  setAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): Promise<void> {
    return this.db.transaction('rw', this.db.setAside, () => this.keepAside(profileId, gameId, data, reason));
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
