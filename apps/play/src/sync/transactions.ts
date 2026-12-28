// The writes sync makes to the device's data, each inside one store transaction (save sync §7, rules 7 to 9; packet
// K5b, B6, B8, B12, B13). They never touch a record the session is writing in a way rule 2 cannot see: a replaced
// `data` always raises `version`.
import { type JsonValue, saveSize } from '@toheplay/contract';
import type { Profile, SaveRecord, StoreTransaction } from '../store/types.ts';

/** The record without the fields named, as a new object (the store's types allow no `undefined` in their place). */
export function without<K extends 'inFlight' | 'notFoundVersion' | 'refusedVersion'>(
  record: SaveRecord,
  ...fields: K[]
): SaveRecord {
  const copy: Record<string, unknown> = { ...record };
  for (const field of fields) delete copy[field];
  return copy as unknown as SaveRecord;
}

/** Whether the device still holds `profileId`: a write for a profile the device left is dropped. */
async function holds(tx: StoreTransaction, profileId: string): Promise<boolean> {
  return (await tx.profile())?.id === profileId;
}

/**
 * Rule 7, on `200`: `base` becomes the revision, and the record is pushed only if its `version` is still the one
 * pushed; a newer save stays unpushed on top of the new base. Returns the record as written.
 */
export async function applyPushed(
  tx: StoreTransaction,
  profileId: string,
  gameId: string,
  version: number,
  revision: number,
): Promise<SaveRecord | undefined> {
  const record = await tx.record(profileId, gameId);
  if (!record) return undefined;
  const next: SaveRecord = {
    ...without(record, 'inFlight', 'notFoundVersion'),
    base: revision,
    unpushed: record.version === version ? 0 : record.unpushed,
  };
  await tx.put(next);
  return next;
}

/** Clears `inFlight` once an answer is applied (packet K5b, B7), with other changes to the record. */
export async function applyAnswer(
  tx: StoreTransaction,
  profileId: string,
  gameId: string,
  change: (record: SaveRecord) => SaveRecord = (record) => record,
): Promise<SaveRecord | undefined> {
  const record = await tx.record(profileId, gameId);
  if (!record) return undefined;
  const next = change(without(record, 'inFlight'));
  await tx.put(next);
  return next;
}

/** A save the server holds, as the API answers it. */
export interface ServerSave {
  readonly revision: number;
  readonly data: JsonValue;
  /** When it was last pushed, in ms since the epoch: the shelf's order, on a device that pulls it, is the player's. */
  readonly updatedAt: number;
}

/**
 * Rule 8 with a `null` base: the record's current `data`, whatever its version, is set aside (`conflict`), and the
 * server's save becomes the record, pushed, with its revision as `base` and `version` raised.
 */
export async function takeServerSave(
  tx: StoreTransaction,
  profileId: string,
  gameId: string,
  save: ServerSave,
): Promise<SaveRecord | undefined> {
  if (!(await holds(tx, profileId))) return undefined;
  const record = await tx.record(profileId, gameId);
  if (record) await tx.setAside(profileId, gameId, record.data, 'conflict');
  const next: SaveRecord = {
    ...(record ? without(record, 'inFlight', 'refusedVersion', 'notFoundVersion') : {}),
    profileId,
    gameId,
    data: save.data,
    base: save.revision,
    unpushed: 0,
    version: (record?.version ?? 0) + 1,
    bytes: saveSize(save.data),
    updatedAt: save.updatedAt,
  };
  await tx.put(next);
  return next;
}

/**
 * Rule 9's check-and-set: writes a fetched save only if the record is still not unpushed and its `base` (`null` as 0,
 * no record as a `null` base) is below the fetched revision. Returns the record written, or `undefined`.
 */
export async function writePulled(
  tx: StoreTransaction,
  profileId: string,
  gameId: string,
  save: ServerSave,
): Promise<SaveRecord | undefined> {
  if (!(await holds(tx, profileId))) return undefined;
  const record = await tx.record(profileId, gameId);
  if (record?.unpushed === 1 || (record?.base ?? 0) >= save.revision) return undefined;
  const next: SaveRecord = {
    ...(record ? without(record, 'inFlight', 'refusedVersion', 'notFoundVersion') : {}),
    profileId,
    gameId,
    data: save.data,
    base: save.revision,
    unpushed: 0,
    version: (record?.version ?? 0) + 1,
    bytes: saveSize(save.data),
    updatedAt: save.updatedAt,
  };
  await tx.put(next);
  return next;
}

/**
 * The switch of ADR-0009 §7 and identity §4.4 (packet K5b, B12), in one transaction: every unpushed record of the
 * profile the device holds goes to `setAside` (`switched-profile`, the cap applies), its records are deleted, and
 * `meta.profile` becomes `next`, or is removed when the device no longer holds any (B8). Nothing happens to the
 * records when `next` is the profile already held. Returns how many saves were set aside.
 */
export async function switchProfile(tx: StoreTransaction, next: Profile | undefined): Promise<number> {
  const current = await tx.profile();
  let kept = 0;
  if (current && current.id !== next?.id) {
    for (const record of await tx.records(current.id)) {
      if (record.unpushed === 1) {
        await tx.setAside(current.id, record.gameId, record.data, 'switched-profile');
        kept++;
      }
      await tx.remove(current.id, record.gameId);
    }
  }
  await tx.setProfile(next);
  return kept;
}

/** A profile deleted by its player (packet K5b, B13; identity §4.5): its local data goes, and `meta.profile`. */
export async function forgetProfile(tx: StoreTransaction, profileId: string): Promise<void> {
  for (const record of await tx.records(profileId)) await tx.remove(profileId, record.gameId);
  await tx.removeSetAside(profileId);
  if ((await tx.profile())?.id === profileId) await tx.setProfile(undefined);
}

/** How many saves of the profile are not yet on the server: what B12's confirm screen tells the player. */
export async function unsyncedCount(tx: StoreTransaction, profileId: string): Promise<number> {
  return (await tx.records(profileId)).filter((record) => record.unpushed === 1).length;
}
