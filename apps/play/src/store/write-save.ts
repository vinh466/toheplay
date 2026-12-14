// Rule 2 of save sync §7, shared by both stores so they order the steps the same way (packet K5a, H11).
import type { JsonValue } from '@toheplay/contract';
import type { SaveRecord, SetAsideReason, WriteOutcome, WriteSaveInput } from './types.ts';

/** The steps of one write, inside one transaction of the store. */
export interface RecordTransaction {
  get(): Promise<SaveRecord | undefined>;
  put(record: SaveRecord): Promise<unknown>;
  setAside(data: JsonValue, reason: SetAsideReason): Promise<void>;
}

/**
 * When the record's version is still `seenVersion`, replaces `data`, raises `version`, keeps `base` and marks the
 * record unpushed; otherwise sets the save aside (`stale-session`).
 *
 * `onWriting` runs before the new record is written, not after: Dexie 4's `liveQuery` shows a write to watchers in the
 * same tab as soon as it is issued, before it commits (its optimistic updates), so the session must already expect the
 * new version, or it would take its own write for a change underneath (H12) and restart the game.
 */
export async function writeUnderRule2(
  tx: RecordTransaction,
  input: WriteSaveInput,
  now: number,
): Promise<WriteOutcome> {
  const current = await tx.get();
  if ((current?.version ?? 0) !== input.seenVersion) {
    await tx.setAside(input.data, 'stale-session');
    return { kind: 'set-aside' };
  }
  const version = (current?.version ?? 0) + 1;
  input.onWriting(version);
  await tx.put({
    // Sync's own fields (packet K5b, B10) stay: `pushedAt` keeps rule 4's spacing, `inFlight` rule 11's retry.
    ...current,
    profileId: input.profileId,
    gameId: input.gameId,
    data: input.data,
    base: current?.base ?? null,
    unpushed: 1,
    version,
    bytes: input.bytes,
    updatedAt: now,
  });
  return { kind: 'written', version };
}
