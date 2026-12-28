// The in-memory device store: the same rules as the Dexie store, for the unit tests on Node (packet K5a, H16).
import type { JsonValue } from '@toheplay/contract';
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

const key = (profileId: string, gameId: string) => `${profileId}\u0000${gameId}`;

export class MemoryStore implements SyncStore {
  readonly records = new Map<string, SaveRecord>();
  readonly setAsides: SetAsideSave[] = [];
  current: Profile | undefined;
  /** When set, the next writes fail as a full disk would, after `onWriting` (the transaction aborts). */
  failWrites = false;
  /**
   * When set, watchers see a save's record as soon as its write is issued, before `writeSave` resolves: what Dexie 4's
   * optimistic `liveQuery` can do. Otherwise they see it a microtask after the write.
   */
  emitOnWrite = false;
  private lastId = 0;
  private readonly watchers = new Set<{ now: () => void; later: () => void }>();
  /** Transactions run one after another, as IndexedDB runs overlapping read-write transactions. */
  private queue: Promise<unknown> = Promise.resolve();

  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  async profile(): Promise<Profile | undefined> {
    return this.current;
  }

  async ensureProfile(): Promise<Profile> {
    this.current ??= { id: crypto.randomUUID(), username: null, server: 'local' };
    this.changed();
    return this.current;
  }

  /** Replaces or removes the device's profile, as K5b's entry flow or a switch does. */
  setProfile(profile: Profile | undefined): void {
    this.current = profile;
    this.changed();
  }

  async record(profileId: string, gameId: string): Promise<SaveRecord | undefined> {
    return this.records.get(key(profileId, gameId));
  }

  /** Writes a record directly, as a pull (rule 9) does. */
  putRecord(record: SaveRecord): void {
    this.records.set(key(record.profileId, record.gameId), record);
    this.changed();
  }

  deleteRecord(profileId: string, gameId: string): void {
    this.records.delete(key(profileId, gameId));
    this.changed();
  }

  async writeSave(input: WriteSaveInput): Promise<WriteOutcome> {
    await Promise.resolve();
    return writeUnderRule2(
      {
        get: async () => this.records.get(key(input.profileId, input.gameId)),
        put: (record) => {
          if (this.failWrites) return Promise.reject(new Error('QuotaExceededError'));
          this.records.set(key(record.profileId, record.gameId), record);
          if (this.emitOnWrite) for (const watcher of [...this.watchers]) watcher.now();
          this.changed();
          // The write resolves a turn later, as an IndexedDB request does.
          return new Promise((resolve) => setImmediate(resolve));
        },
        setAside: async (data, reason) => {
          this.keepAside(input.profileId, input.gameId, data, reason);
          this.changed();
        },
      },
      input,
      this.now(),
    );
  }

  async setAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): Promise<void> {
    this.keepAside(profileId, gameId, data, reason);
    this.changed();
  }

  async setAsideSaves(profileId: string, gameId: string): Promise<SetAsideSave[]> {
    return this.setAsides.filter((s) => s.profileId === profileId && s.gameId === gameId);
  }

  watch(profileId: string, gameId: string, listener: (state: Watched) => void): () => void {
    let last: string | undefined;
    const emit = () => {
      const state: Watched = {
        recordVersion: this.records.get(key(profileId, gameId))?.version,
        profileId: this.current?.id,
      };
      const text = JSON.stringify(state);
      if (text === last) return;
      last = text;
      listener(state);
    };
    const watcher = { now: emit, later: () => queueMicrotask(emit) };
    this.watchers.add(watcher);
    watcher.later();
    return () => {
      this.watchers.delete(watcher);
    };
  }

  transaction<T>(body: (tx: StoreTransaction) => Promise<T>): Promise<T> {
    const tx: StoreTransaction = {
      record: async (profileId, gameId) => this.records.get(key(profileId, gameId)),
      put: async (record) => {
        this.records.set(key(record.profileId, record.gameId), record);
      },
      remove: async (profileId, gameId) => {
        this.records.delete(key(profileId, gameId));
      },
      records: async (profileId) => [...this.records.values()].filter((r) => r.profileId === profileId),
      setAside: async (profileId, gameId, data, reason) => this.keepAside(profileId, gameId, data, reason),
      removeSetAside: async (profileId) => {
        for (const save of this.setAsides.filter((s) => s.profileId === profileId)) {
          this.setAsides.splice(this.setAsides.indexOf(save), 1);
        }
      },
      profile: async () => this.current,
      setProfile: async (profile) => {
        this.current = profile;
      },
    };
    const run = this.queue.then(() => body(tx));
    this.queue = run.then(
      () => this.changed(),
      () => this.changed(),
    );
    return run;
  }

  watchUnpushed(listener: (records: SaveRecord[]) => void): () => void {
    return this.watchThe((record) => record.unpushed === 1, listener);
  }

  watchRecords(profileId: string, listener: (records: SaveRecord[]) => void): () => void {
    return this.watchThe((record) => record.profileId === profileId, listener);
  }

  private watchThe(which: (record: SaveRecord) => boolean, listener: (records: SaveRecord[]) => void): () => void {
    let last: string | undefined;
    const emit = () => {
      const records = [...this.records.values()].filter(which);
      const text = JSON.stringify(records);
      if (text === last) return;
      last = text;
      listener(records);
    };
    const watcher = { now: emit, later: () => queueMicrotask(emit) };
    this.watchers.add(watcher);
    watcher.later();
    return () => {
      this.watchers.delete(watcher);
    };
  }

  watchProfile(listener: (profile: Profile | undefined) => void): () => void {
    let last: string | undefined = 'none yet';
    const emit = () => {
      const text = JSON.stringify(this.current ?? null);
      if (text === last) return;
      last = text;
      listener(this.current);
    };
    const watcher = { now: emit, later: () => queueMicrotask(emit) };
    this.watchers.add(watcher);
    watcher.later();
    return () => {
      this.watchers.delete(watcher);
    };
  }

  private keepAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): void {
    this.setAsides.push({ id: ++this.lastId, profileId, gameId, data, keptAt: this.now(), reason });
    const mine = this.setAsides.filter((s) => s.profileId === profileId && s.gameId === gameId);
    for (const old of mine.slice(0, Math.max(0, mine.length - MAX_SET_ASIDE))) {
      this.setAsides.splice(this.setAsides.indexOf(old), 1);
    }
  }

  private changed(): void {
    for (const watcher of [...this.watchers]) watcher.later();
  }
}
