// The data the Play app keeps on the device (packet K5a, H10; save sync §7; ADR-0009). The store is an interface so
// the session's rules run on Node against the in-memory version and in browsers against Dexie.
import type { JsonValue } from '@toheplay/contract';

/** One record per profile and game: the local save and what sync needs (save sync §7). */
export interface SaveRecord {
  readonly profileId: string;
  readonly gameId: string;
  /** The local save. */
  readonly data: JsonValue;
  /** The server revision `data` descends from; `null` until a push or a pull succeeds (K5b). */
  readonly base: number | null;
  /** `1` while `data` holds changes the server does not have. A number, since IndexedDB cannot index booleans. */
  readonly unpushed: 0 | 1;
  /** Raised by every change of `data`. No record counts as version 0. */
  readonly version: number;
  /** The save's size, `saveSize(data)`. */
  readonly bytes: number;
  /** When `data` last changed, in ms since the epoch. */
  readonly updatedAt: number;
  // K5b's fields, none indexed, so they need no new Dexie version (packet K5b, B10).
  /** When the last push of this record started, in ms since the epoch: rule 4's spacing, across tabs and reloads. */
  readonly pushedAt?: number;
  /** A push sent with no usable answer yet: its exact body and the `version` it carried (rule 11). */
  readonly inFlight?: InFlightPush;
  /** The `version` the server refused with `400` or `413` (rule 12): not pushed again until `version` is above it. */
  readonly refusedVersion?: number;
  /** The game version that met a `404` while the device still held the profile (rule 13). */
  readonly notFoundVersion?: string;
}

/** A push whose answer was lost, kept so its retry sends the same text (save sync §4, rule 11). */
export interface InFlightPush {
  readonly body: string;
  readonly version: number;
}

/** Why a save was set aside: rule 2, rule 8, or the device taking another profile (ADR-0009, decision 7). */
export type SetAsideReason = 'stale-session' | 'conflict' | 'switched-profile';

/** A save kept aside, never pushed, until a later version offers a choice (save sync §7). */
export interface SetAsideSave {
  readonly id?: number;
  readonly profileId: string;
  readonly gameId: string;
  readonly data: JsonValue;
  readonly keptAt: number;
  readonly reason: SetAsideReason;
}

/** The newest set-aside saves kept per profile and game; setting a fourth aside drops the oldest. */
export const MAX_SET_ASIDE = 3;

/** The one profile a device holds (ADR-0009, decision 3). */
export interface Profile {
  /** A UUIDv4. */
  readonly id: string;
  readonly username: string | null;
  /** `local` until K5b's entry flow succeeds. */
  readonly server: 'local' | 'created';
}

/** What `writeSave` did. Either way the save is stored. */
export type WriteOutcome = { readonly kind: 'written'; readonly version: number } | { readonly kind: 'set-aside' };

export interface WriteSaveInput {
  readonly profileId: string;
  readonly gameId: string;
  readonly data: JsonValue;
  readonly bytes: number;
  /** The record version the session saw (0 for none). */
  readonly seenVersion: number;
  /** Called with the new version inside the transaction, before it commits. */
  readonly onWriting: (version: number) => void;
}

/** What a session watches (H12): its record's version and the device's profile. */
export interface Watched {
  /** The record's version, or `undefined` when there is no record. */
  readonly recordVersion: number | undefined;
  /** The id of the profile the device holds, or `undefined` when it holds none. */
  readonly profileId: string | undefined;
}

export interface DeviceStore {
  /** The device's profile, or `undefined`. */
  profile(): Promise<Profile | undefined>;
  /** The device's profile; on the first visit, a new local one (`crypto.randomUUID()`, no username). */
  ensureProfile(): Promise<Profile>;
  record(profileId: string, gameId: string): Promise<SaveRecord | undefined>;
  /**
   * Rule 2, in one transaction: when the record's version is still `seenVersion`, replaces `data`, raises `version`,
   * keeps `base` and marks it unpushed; otherwise sets the save aside (`stale-session`).
   */
  writeSave(input: WriteSaveInput): Promise<WriteOutcome>;
  /** Sets a save aside, keeping the newest `MAX_SET_ASIDE` per profile and game. K5b's rule 8 uses it too. */
  setAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): Promise<void>;
  setAsideSaves(profileId: string, gameId: string): Promise<SetAsideSave[]>;
  /** Calls `listener` with the watched state now and after every change, until the returned function is called. */
  watch(profileId: string, gameId: string, listener: (state: Watched) => void): () => void;
}

/** The steps of one transaction over `records`, `setAside` and `meta` (packet K5b: rules 7 to 9, B12, B13). */
export interface StoreTransaction {
  record(profileId: string, gameId: string): Promise<SaveRecord | undefined>;
  put(record: SaveRecord): Promise<void>;
  remove(profileId: string, gameId: string): Promise<void>;
  /** Every record of the profile. */
  records(profileId: string): Promise<SaveRecord[]>;
  /** Sets a save aside, keeping the newest `MAX_SET_ASIDE` per profile and game. */
  setAside(profileId: string, gameId: string, data: JsonValue, reason: SetAsideReason): Promise<void>;
  /** Deletes every set-aside save of the profile. */
  removeSetAside(profileId: string): Promise<void>;
  profile(): Promise<Profile | undefined>;
  /** Replaces the device's profile, or removes it. */
  setProfile(profile: Profile | undefined): Promise<void>;
}

/** What sync needs beyond the hub's store (packet K5b, B1). */
export interface SyncStore extends DeviceStore {
  /** Runs `body` in one transaction. `body` awaits only the transaction's own steps. */
  transaction<T>(body: (tx: StoreTransaction) => Promise<T>): Promise<T>;
  /** Calls `listener` with every unpushed record now and after every change, from any tab, until stopped. */
  watchUnpushed(listener: (records: SaveRecord[]) => void): () => void;
  /** Calls `listener` with every record of the profile now and after every change, from any tab, until stopped. */
  watchRecords(profileId: string, listener: (records: SaveRecord[]) => void): () => void;
  /** Calls `listener` with the device's profile now and after every change, from any tab, until stopped. */
  watchProfile(listener: (profile: Profile | undefined) => void): () => void;
}
