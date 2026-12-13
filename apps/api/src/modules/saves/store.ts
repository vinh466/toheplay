// The saves of profiles, and their revisions: the storage half of the save-sync protocol
// (docs/architecture/contracts/save-sync.md; packet K11, V1, V2 and V5).
//
// A push is a compare-and-set on `revision`. A push and the drop of a deleted profile take the same per-profile
// advisory lock, so a push that passed the resolver before the profile was deleted either commits before the drop
// (which then deletes its row) or sees `deleted_profiles` and stores nothing. Without the lock, a push could insert
// while the drop runs and commit after it, leaving a row nothing would ever delete.
import { sql, type Transaction } from 'kysely';
import type { Clock } from '../../platform/clock.ts';
import type { SavesDb, SavesTables } from './db.ts';

// What the list answers for each game: enough to pull only what changed.
export interface SaveSummary {
  readonly gameId: string;
  readonly revision: number;
  readonly updatedAt: Date;
  readonly bytes: number;
}

export interface StoredSave extends SaveSummary {
  // JSON.stringify of the save data, as stored.
  readonly text: string;
}

export interface PushInput {
  readonly profileId: string;
  readonly gameId: string;
  // null for the first save of this game on this profile.
  readonly baseRevision: number | null;
  // JSON.stringify of save data that passed inspectSaveData, and its UTF-8 length.
  readonly text: string;
  readonly bytes: number;
}

export type PushOutcome =
  | { readonly kind: 'stored'; readonly revision: number; readonly updatedAt: Date }
  // The data equals the stored save's, whatever the base: nothing is written, and the current revision is answered.
  | { readonly kind: 'unchanged'; readonly revision: number; readonly updatedAt: Date }
  // The base does not match: the current revision, or nulls when there is no save.
  | { readonly kind: 'conflict'; readonly revision: number | null; readonly updatedAt: Date | null }
  // identity deleted the profile after the resolver let the request through (V5).
  | { readonly kind: 'profile_deleted' };

export class SaveStore {
  readonly #db: SavesDb;
  readonly #clock: Clock;

  constructor(db: SavesDb, clock: Clock) {
    this.#db = db;
    this.#clock = clock;
  }

  // Every save of a profile, without its data, by game id.
  async list(profileId: string): Promise<SaveSummary[]> {
    const rows = await this.#db
      .selectFrom('saves')
      .select(['game_id', 'revision', 'updated_at', 'bytes'])
      .where('profile_id', '=', profileId)
      .orderBy('game_id')
      .execute();
    return rows.map((row) => ({
      gameId: row.game_id,
      revision: Number(row.revision),
      updatedAt: row.updated_at,
      bytes: row.bytes,
    }));
  }

  async get(profileId: string, gameId: string): Promise<StoredSave | undefined> {
    const row = await this.#db
      .selectFrom('saves')
      .select(['game_id', 'revision', 'updated_at', 'bytes', 'data'])
      .where('profile_id', '=', profileId)
      .where('game_id', '=', gameId)
      .executeTakeFirst();
    if (row === undefined) return undefined;
    return {
      gameId: row.game_id,
      revision: Number(row.revision),
      updatedAt: row.updated_at,
      bytes: row.bytes,
      text: row.data,
    };
  }

  // The compare-and-set of V2, in one transaction. A push whose data equals the stored data is a replay (an answer
  // that was lost, save sync §4): it stores nothing and answers the current revision, whatever its base. Otherwise a
  // null base stores revision 1 when there is no save; a base equal to the current revision stores revision + 1;
  // anything else is a conflict and stores nothing. "Equal" is the stored text, byte for byte: both sides are
  // JSON.stringify of the parsed data, so whitespace never counts and key order does `[A]`.
  async push(input: PushInput): Promise<PushOutcome> {
    const { profileId, gameId, baseRevision, text, bytes } = input;
    return this.#db.transaction().execute(async (tx): Promise<PushOutcome> => {
      await lockProfile(tx, profileId);
      const deleted = await tx
        .selectFrom('deleted_profiles')
        .select(['profile_id'])
        .where('profile_id', '=', profileId)
        .executeTakeFirst();
      if (deleted !== undefined) return { kind: 'profile_deleted' };

      // Compared in the database, the sizes first, so the stored data never travels back.
      const same = await tx
        .selectFrom('saves')
        .select(['revision', 'updated_at'])
        .where('profile_id', '=', profileId)
        .where('game_id', '=', gameId)
        .where('bytes', '=', bytes)
        .where('data', '=', text)
        .executeTakeFirst();
      if (same !== undefined) {
        return { kind: 'unchanged', revision: Number(same.revision), updatedAt: same.updated_at };
      }

      const now = this.#clock();
      const written =
        baseRevision === null
          ? await tx
              .insertInto('saves')
              .values({ profile_id: profileId, game_id: gameId, revision: 1, data: text, bytes, updated_at: now })
              .onConflict((oc) => oc.columns(['profile_id', 'game_id']).doNothing())
              .returning(['revision', 'updated_at'])
              .executeTakeFirst()
          : await tx
              .updateTable('saves')
              .set({ revision: baseRevision + 1, data: text, bytes, updated_at: now })
              .where('profile_id', '=', profileId)
              .where('game_id', '=', gameId)
              .where('revision', '=', String(baseRevision))
              .returning(['revision', 'updated_at'])
              .executeTakeFirst();
      if (written !== undefined) {
        return { kind: 'stored', revision: Number(written.revision), updatedAt: written.updated_at };
      }

      const current = await tx
        .selectFrom('saves')
        .select(['revision', 'updated_at'])
        .where('profile_id', '=', profileId)
        .where('game_id', '=', gameId)
        .executeTakeFirst();
      return {
        kind: 'conflict',
        revision: current === undefined ? null : Number(current.revision),
        updatedAt: current?.updated_at ?? null,
      };
    });
  }

  // The `identity.profile_deleted` handler (V5): records the profile as deleted and deletes its saves, in one
  // transaction. Idempotent: a second delivery changes nothing.
  async dropProfile(profileId: string): Promise<void> {
    await this.#db.transaction().execute(async (tx) => {
      await lockProfile(tx, profileId);
      await tx
        .insertInto('deleted_profiles')
        .values({ profile_id: profileId, deleted_at: this.#clock() })
        .onConflict((oc) => oc.column('profile_id').doNothing())
        .execute();
      await tx.deleteFrom('saves').where('profile_id', '=', profileId).execute();
    });
  }
}

// A transaction-scoped advisory lock per profile, shared by push and dropProfile. The key is a 64-bit hash of
// 'saves:<profile id>'; a collision only makes two profiles wait for each other.
async function lockProfile(tx: Transaction<SavesTables>, profileId: string): Promise<void> {
  await sql`select pg_advisory_xact_lock(hashtextextended(${`saves:${profileId.toLowerCase()}`}, 0))`.execute(tx);
}
