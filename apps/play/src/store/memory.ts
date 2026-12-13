// The in-memory device store: the same rules as the Dexie store, for the unit tests on Node (packet K5a, H16).
import type { JsonValue } from '@toheplay/contract';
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

const key = (profileId: string, gameId: string) => `${profileId}\u0000${gameId}`;

export class MemoryStore implements DeviceStore {
  readonly records = new Map<string, SaveRecord>();
  readonly setAsides: SetAsideSave[] = [];
  current: Profile | undefined;
  /** When set, the next writes fail as a full disk would, after `onWriting` (the transaction aborts). */
  failWrites = false;
  private lastId = 0;
  private readonly watchers = new Set<() => void>();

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
    const current = this.records.get(key(input.profileId, input.gameId));
    if ((current?.version ?? 0) !== input.seenVersion) {
      this.keepAside(input.profileId, input.gameId, input.data, 'stale-session');
      this.changed();
      return { kind: 'set-aside' };
    }
    const version = (current?.version ?? 0) + 1;
    input.onWriting(version);
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.records.set(key(input.profileId, input.gameId), {
      profileId: input.profileId,
      gameId: input.gameId,
      data: input.data,
      base: current?.base ?? null,
      unpushed: 1,
      version,
      bytes: input.bytes,
      updatedAt: this.now(),
    });
    this.changed();
    return { kind: 'written', version };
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
    const watcher = () => queueMicrotask(emit);
    this.watchers.add(watcher);
    watcher();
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
    for (const watcher of [...this.watchers]) watcher();
  }
}
