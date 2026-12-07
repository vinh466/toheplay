// The saves module and the save-sync protocol (docs/architecture/contracts/save-sync.md; packet K11), against a
// throwaway PostgreSQL, through the whole app.
import { randomUUID } from 'node:crypto';
import { DEFAULT_SAVE_BYTES, MAX_SAVE_DEPTH } from '@toheplay/contract';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { RETENTION_DAYS } from '../src/modules/identity/device-profiles.ts';
import { SAVE_PUSH_POINTS } from '../src/modules/identity/index.ts';
import {
  type CallOptions,
  call,
  deleteProfile,
  type Harness,
  newDevice,
  profileOwner,
  startHarness,
} from './support/identity-harness.ts';
import { BIG_GAME_SAVE_BYTES } from './support/settings.ts';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});

afterAll(async () => {
  await h?.stop();
});

const savePath = (profileId: string, gameId = 'hello') => `/api/saves/${profileId}/${gameId}`;

function push(profileId: string, cookie: string | undefined, body: unknown, gameId = 'hello', options?: CallOptions) {
  return call(h.app, 'POST', savePath(profileId, gameId), body, { cookie, ...options });
}

function read(profileId: string, cookie: string | undefined, gameId = 'hello') {
  return call(h.app, 'GET', savePath(profileId, gameId), undefined, { cookie });
}

function list(profileId: string, cookie: string | undefined) {
  return call(h.app, 'GET', `/api/saves/${profileId}`, undefined, { cookie });
}

async function rowsOf(profileId: string): Promise<{ game_id: string; revision: string; data: string }[]> {
  const { rows } = await sql<{ game_id: string; revision: string; data: string }>`
    select game_id, revision, data from saves.saves where profile_id = ${profileId} order by game_id`.execute(h.db);
  return rows;
}

// A device with one profile.
async function player(): Promise<{ profileId: string; cookie: string }> {
  const profileId = randomUUID();
  return { profileId, cookie: await newDevice(h.app, profileId) };
}

// A string save of exactly `bytes` UTF-8 bytes once stringified (the two quotes count).
const saveOfBytes = (bytes: number) => 'x'.repeat(bytes - 2);

describe('push, read and list', () => {
  it('stores a first save as revision 1, then reads it back and lists it', async () => {
    const { profileId, cookie } = await player();
    const data = { level: 3, items: ['a', 'b'], name: 'Tò He' };
    const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
    const pushed = await push(profileId, cookie, { baseRevision: null, data });
    expect(pushed).toMatchObject({ status: 200, body: { revision: 1, updatedAt: h.now().toISOString() } });
    expect(pushed.headers.get('cache-control')).toBe('no-store');

    const got = await read(profileId, cookie);
    expect(got).toMatchObject({
      status: 200,
      body: { gameId: 'hello', revision: 1, updatedAt: h.now().toISOString(), bytes },
    });
    expect((got.body as { data: unknown }).data).toEqual(data);

    const listed = await list(profileId, cookie);
    expect(listed).toEqual(
      expect.objectContaining({
        status: 200,
        body: { saves: [{ gameId: 'hello', revision: 1, updatedAt: h.now().toISOString(), bytes }] },
      }),
    );
  });

  it('lists nothing and reads 404 for a profile without saves', async () => {
    const { profileId, cookie } = await player();
    expect(await list(profileId, cookie)).toMatchObject({ status: 200, body: { saves: [] } });
    expect(await read(profileId, cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
  });

  it('updates on the current revision, refuses a stale base with 409 and the current revision, then takes a replay on it', async () => {
    const { profileId, cookie } = await player();
    expect((await push(profileId, cookie, { baseRevision: null, data: { v: 1 } })).body).toMatchObject({ revision: 1 });
    expect((await push(profileId, cookie, { baseRevision: 1, data: { v: 2 } })).body).toMatchObject({ revision: 2 });

    const stale = await push(profileId, cookie, { baseRevision: 1, data: { v: 'stale' } });
    expect(stale).toMatchObject({
      status: 409,
      body: { error: 'conflict', revision: 2, updatedAt: h.now().toISOString() },
    });
    expect((await read(profileId, cookie)).body).toMatchObject({ revision: 2, data: { v: 2 } });

    // The device's save descends from a server revision, so it pushes again on top of the server's (V2).
    const replay = await push(profileId, cookie, { baseRevision: 2, data: { v: 'stale' } });
    expect(replay).toMatchObject({ status: 200, body: { revision: 3 } });
    expect((await read(profileId, cookie)).body).toMatchObject({ revision: 3, data: { v: 'stale' } });
  });

  it('refuses a non-null base with no save (nulls) and a first push over an existing save', async () => {
    const { profileId, cookie } = await player();
    const orphan = await push(profileId, cookie, { baseRevision: 4, data: 1 });
    expect(orphan).toMatchObject({ status: 409, body: { error: 'conflict', revision: null, updatedAt: null } });
    expect(await rowsOf(profileId)).toEqual([]);

    expect((await push(profileId, cookie, { baseRevision: null, data: 1 })).status).toBe(200);
    const again = await push(profileId, cookie, { baseRevision: null, data: 2 });
    expect(again).toMatchObject({ status: 409, body: { error: 'conflict', revision: 1 } });
    expect((await read(profileId, cookie)).body).toMatchObject({ revision: 1, data: 1 });
  });

  it('keeps one save per game', async () => {
    const { profileId, cookie } = await player();
    expect((await push(profileId, cookie, { baseRevision: null, data: 'h' })).status).toBe(200);
    expect((await push(profileId, cookie, { baseRevision: null, data: 'b' }, 'big')).status).toBe(200);
    const listed = await list(profileId, cookie);
    expect((listed.body as { saves: { gameId: string }[] }).saves.map((s) => s.gameId)).toEqual(['big', 'hello']);
  });

  it('lets exactly one of two concurrent pushes on the same base win', async () => {
    const { profileId, cookie } = await player();
    const firsts = await Promise.all([
      push(profileId, cookie, { baseRevision: null, data: 'a' }),
      push(profileId, cookie, { baseRevision: null, data: 'b' }),
    ]);
    expect(firsts.map((r) => r.status).sort()).toEqual([200, 409]);

    for (let round = 0; round < 5; round += 1) {
      const base = (await read(profileId, cookie)).body as { revision: number };
      const results = await Promise.all([
        push(profileId, cookie, { baseRevision: base.revision, data: `x${round}` }),
        push(profileId, cookie, { baseRevision: base.revision, data: `y${round}` }),
      ]);
      expect(results.map((r) => r.status).sort(), `round ${round}`).toEqual([200, 409]);
      const loser = results.find((r) => r.status === 409);
      expect(loser?.body).toMatchObject({ revision: base.revision + 1 });
    }
    expect((await read(profileId, cookie)).body).toMatchObject({ revision: 6 });
  });
});

describe('ownership and CSRF', () => {
  it("answers 404 for another device's profile and without a cookie, on every route", async () => {
    const owner = await player();
    expect((await push(owner.profileId, owner.cookie, { baseRevision: null, data: 1 })).status).toBe(200);
    const stranger = await player();
    for (const cookie of [stranger.cookie, undefined, 'forged-credential']) {
      expect(await list(owner.profileId, cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
      expect(await read(owner.profileId, cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
      const pushed = await push(owner.profileId, cookie, { baseRevision: 1, data: 2 });
      expect(pushed).toMatchObject({ status: 404, body: { error: 'not_found' } });
    }
    expect((await read(owner.profileId, owner.cookie)).body).toMatchObject({ revision: 1, data: 1 });
  });

  it('refuses a push without the right Origin or JSON with 403 and stores nothing', async () => {
    const { profileId, cookie } = await player();
    const body = { baseRevision: null, data: 1 };
    for (const options of [
      { origin: null },
      { origin: 'https://evil.example' },
      { contentType: 'text/plain' },
      { secFetchSite: 'cross-site' },
    ] satisfies CallOptions[]) {
      const refused = await push(profileId, cookie, body, 'hello', options);
      expect(refused, JSON.stringify(options)).toMatchObject({ status: 403, body: { error: 'forbidden' } });
    }
    expect(await rowsOf(profileId)).toEqual([]);
  });
});

describe('server limits', () => {
  it('answers 404 for a game that is not known', async () => {
    const { profileId, cookie } = await player();
    const pushed = await push(profileId, cookie, { baseRevision: null, data: 1 }, 'not-a-game');
    expect(pushed).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect(await rowsOf(profileId)).toEqual([]);
  });

  it("takes a save of exactly the game's budget and refuses one byte more with 413", async () => {
    const { profileId, cookie } = await player();
    const over = await push(profileId, cookie, { baseRevision: null, data: saveOfBytes(DEFAULT_SAVE_BYTES + 1) });
    expect(over).toMatchObject({ status: 413, body: { error: 'too_large' } });
    expect(await rowsOf(profileId)).toEqual([]);
    const exact = await push(profileId, cookie, { baseRevision: null, data: saveOfBytes(DEFAULT_SAVE_BYTES) });
    expect(exact.status).toBe(200);
    expect((await list(profileId, cookie)).body).toMatchObject({ saves: [{ bytes: DEFAULT_SAVE_BYTES }] });
  });

  it('takes a 1 MiB save for a game whose budget allows it, past the default 16 KiB body limit', async () => {
    const { profileId, cookie } = await player();
    const data = saveOfBytes(BIG_GAME_SAVE_BYTES);
    expect((await push(profileId, cookie, { baseRevision: null, data }, 'big')).status).toBe(200);
    const got = await read(profileId, cookie, 'big');
    expect(got).toMatchObject({ status: 200, body: { bytes: BIG_GAME_SAVE_BYTES } });
    expect((got.body as { data: string }).data).toBe(data);
  });

  it('refuses a 2 MiB body with 413 before parsing it', async () => {
    const { profileId, cookie } = await player();
    // Not even JSON: a parse would answer 400, so 413 shows the limit ran first.
    const body = `{"baseRevision":null,"data":"${'x'.repeat(2 * 1024 * 1024)}`;
    const refused = await push(profileId, cookie, body, 'big');
    expect(refused).toMatchObject({ status: 413, body: { error: 'too_large' } });
    expect(await rowsOf(profileId)).toEqual([]);
  });

  it.each([
    ['null data', '{"baseRevision":null,"data":null}'],
    ['an own __proto__ key', '{"baseRevision":null,"data":{"a":1,"__proto__":{"admin":true}}}'],
    [
      `nesting deeper than ${MAX_SAVE_DEPTH}`,
      `{"baseRevision":null,"data":${'['.repeat(MAX_SAVE_DEPTH + 1)}${']'.repeat(MAX_SAVE_DEPTH + 1)}}`,
    ],
    ['nesting 100 000 deep', `{"baseRevision":null,"data":${'['.repeat(100_000)}${']'.repeat(100_000)}}`],
  ])('refuses %s with 400 invalid_save', async (_, body) => {
    const { profileId, cookie } = await player();
    const refused = await push(profileId, cookie, body, 'big');
    expect(refused).toMatchObject({ status: 400, body: { error: 'invalid_save' } });
    expect(await rowsOf(profileId)).toEqual([]);
  });

  it(`takes nesting exactly ${MAX_SAVE_DEPTH} deep`, async () => {
    const { profileId, cookie } = await player();
    const body = `{"baseRevision":null,"data":${'['.repeat(MAX_SAVE_DEPTH)}${']'.repeat(MAX_SAVE_DEPTH)}}`;
    expect((await push(profileId, cookie, body)).status).toBe(200);
  });

  it.each([
    ['a missing baseRevision', { data: 1 }],
    ['no data', { baseRevision: null }],
    ['a zero baseRevision', { baseRevision: 0, data: 1 }],
    ['a string baseRevision', { baseRevision: '1', data: 1 }],
    ['malformed JSON', '{"baseRevision":null,'],
  ])('refuses %s with 400 invalid_request', async (_, body) => {
    const { profileId, cookie } = await player();
    const refused = await push(profileId, cookie, body);
    expect(refused).toMatchObject({ status: 400, body: { error: 'invalid_request' } });
  });

  it('reads back U+0000 and lone surrogates code unit for code unit (L5)', async () => {
    const { profileId, cookie } = await player();
    const data = {
      nul: 'a\u0000b',
      high: 'x\ud800y',
      low: '\udc00',
      pair: '😀',
      reversed: '\udc00\ud800',
      list: ['\u0000', '\ud83d'],
      'key\u0000\udfff': true,
    };
    expect((await push(profileId, cookie, { baseRevision: null, data })).status).toBe(200);

    const got = (await read(profileId, cookie)).body as { data: typeof data };
    expect(got.data).toEqual(data);
    const units = (text: string) => [...Array(text.length).keys()].map((i) => text.charCodeAt(i));
    expect(units(got.data.high)).toEqual([0x78, 0xd800, 0x79]);
    expect(units(got.data.reversed)).toEqual([0xdc00, 0xd800]);
    expect(Object.keys(got.data)).toEqual(Object.keys(data));

    // Stored as JSON text whose non-ASCII characters are escapes or real pairs; nothing was replaced by U+FFFD.
    const [row] = await rowsOf(profileId);
    expect(row?.data).toBe(JSON.stringify(data));
    expect(row?.data).toContain('\\u0000');
    expect(row?.data).toContain('\\ud800');
    expect(row?.data).not.toContain('�');
  });

  it(`answers 429 after ${SAVE_PUSH_POINTS} pushes of one profile, with Retry-After`, async () => {
    const { profileId, cookie } = await player();
    const other = await player();
    for (let i = 0; i < SAVE_PUSH_POINTS; i += 1) {
      const pushed = await push(profileId, cookie, { baseRevision: i === 0 ? null : i, data: i });
      expect(pushed.status, `push ${i + 1}`).toBe(200);
    }
    const limited = await push(profileId, cookie, { baseRevision: SAVE_PUSH_POINTS, data: 'one more' });
    expect(limited).toMatchObject({ status: 429, body: { error: 'try_later', retryAfter: expect.any(Number) } });
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await read(profileId, cookie)).body).toMatchObject({ revision: SAVE_PUSH_POINTS });
    // Per profile: another profile still pushes; reads are not limited.
    expect((await push(other.profileId, other.cookie, { baseRevision: null, data: 1 })).status).toBe(200);
    expect((await list(profileId, cookie)).status).toBe(200);
  });
});

describe('deleted profiles', () => {
  async function savedPlayer() {
    const p = await player();
    expect((await push(p.profileId, p.cookie, { baseRevision: null, data: 1 })).status).toBe(200);
    expect((await push(p.profileId, p.cookie, { baseRevision: null, data: 2 }, 'big')).status).toBe(200);
    return p;
  }

  async function deletedRecord(profileId: string): Promise<number> {
    const { rows } = await sql<{ n: string }>`
      select count(*) as n from saves.deleted_profiles where profile_id = ${profileId}`.execute(h.db);
    return Number(rows[0]?.n);
  }

  it("removes a deleted profile's saves, also when the event is delivered twice", async () => {
    const { profileId, cookie } = await savedPlayer();
    expect((await deleteProfile(h.app, profileId, cookie)).status).toBe(204);
    await h.outbox.dispatchOnce();
    expect(await rowsOf(profileId)).toEqual([]);
    expect(await deletedRecord(profileId)).toBe(1);

    // At-least-once delivery: the same event, delivered again to the saves subscriber.
    const { rows } = await sql<{ id: string }>`
      update identity.outbox set processed_at = null, next_attempt_at = ${h.now()}
      where subscriber = 'saves.profile-deleted' and payload->>'profileId' = ${profileId}
      returning id`.execute(h.db);
    expect(rows).toHaveLength(1);
    expect(await h.outbox.dispatchOnce()).toBeGreaterThanOrEqual(1);
    const { rows: delivered } = await sql<{ attempts: number; processed_at: Date | null }>`
      select attempts, processed_at from identity.outbox where id = ${rows[0]?.id}::bigint`.execute(h.db);
    expect(delivered[0]).toMatchObject({ attempts: 2, processed_at: expect.any(Date) });
    expect(await rowsOf(profileId)).toEqual([]);
    expect(await deletedRecord(profileId)).toBe(1);
  });

  it('leaves no row from a push that resolves before a delete and commits after it', async () => {
    const { profileId, cookie } = await savedPlayer();
    const resolve = h.app.identity.resolveProfile;
    const spy = vi.spyOn(h.app.identity, 'resolveProfile').mockImplementationOnce(async (c, id) => {
      const resolved = await resolve(c, id);
      // Between the resolver and the push's transaction: the profile is deleted and the event delivered.
      expect((await deleteProfile(h.app, profileId, cookie)).status).toBe(204);
      await h.outbox.dispatchOnce();
      return resolved;
    });
    try {
      const pushed = await push(profileId, cookie, { baseRevision: 1, data: 'late' });
      expect(pushed).toMatchObject({ status: 404, body: { error: 'not_found' } });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
    expect(await rowsOf(profileId)).toEqual([]);
    expect(await deletedRecord(profileId)).toBe(1);
  });

  it('leaves no row when the delete is delivered while a first push is in its transaction', async () => {
    const { profileId, cookie } = await player();
    // Another transaction holds an uncommitted row with the same key, so the push's insert waits inside its
    // transaction, after its deleted-profile check. Without the per-profile lock, the delete would be delivered
    // meanwhile (its DELETE cannot see an uncommitted row), and the push would then commit a row nothing deletes.
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let holding = () => {};
    const held = new Promise<void>((resolve) => {
      holding = resolve;
    });
    const holder = h.db.connection().execute(async (conn) => {
      await sql`begin`.execute(conn);
      await sql`
        insert into saves.saves (profile_id, game_id, revision, data, bytes, updated_at)
        values (${profileId}, 'hello', 1, '0', 1, ${h.now()})`.execute(conn);
      holding();
      await released;
      await sql`rollback`.execute(conn);
    });
    await held;
    try {
      const pushing = push(profileId, cookie, { baseRevision: null, data: 'first' });
      await waitUntil(async () => (await lockWaits()) >= 1, 'the push to wait for the uncommitted row');

      expect((await deleteProfile(h.app, profileId, cookie)).status).toBe(204);
      let delivered = false;
      const delivery = h.outbox.dispatchOnce().finally(() => {
        delivered = true;
      });
      // The delivery either finished (without the lock: the bug) or waits for the push's lock.
      await waitUntil(async () => delivered || (await lockWaits()) >= 2, 'the delivery to finish or wait');
      release();
      await holder;

      expect((await pushing).status).toBe(200);
      await delivery;
    } finally {
      release();
      await holder;
    }
    expect(await rowsOf(profileId)).toEqual([]);
    expect(await deletedRecord(profileId)).toBe(1);
  });
});

// Lock requests that are waiting, in this test's own database.
async function lockWaits(): Promise<number> {
  const { rows } = await sql<{ n: string }>`select count(*) as n from pg_locks where not granted`.execute(h.db);
  return Number(rows[0]?.n);
}

async function waitUntil(check: () => Promise<boolean>, what: string): Promise<void> {
  for (let i = 0; i < 400; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`timed out waiting for ${what}`);
}

// Last: it moves the shared clock past the retention window.
describe('use through saves', () => {
  it('marks a profile used only through saves calls, so retention keeps it', async () => {
    const pushed = await player();
    const listed = await player();
    const idle = await player();
    h.advance(60);
    expect((await push(pushed.profileId, pushed.cookie, { baseRevision: null, data: 1 })).status).toBe(200);
    expect((await list(listed.profileId, listed.cookie)).status).toBe(200);
    h.advance(RETENTION_DAYS - 60 + 1);

    await h.app.identity.runRetention();
    expect(await profileOwner(h.db, pushed.profileId)).toEqual(expect.any(String));
    expect(await profileOwner(h.db, listed.profileId)).toEqual(expect.any(String));
    expect(await profileOwner(h.db, idle.profileId)).toBeUndefined();
  });
});
