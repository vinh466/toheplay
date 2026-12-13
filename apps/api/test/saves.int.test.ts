// The saves module and the save-sync protocol (docs/architecture/contracts/save-sync.md; packet K11), against a
// throwaway PostgreSQL, through the whole app.
import { randomUUID } from 'node:crypto';
import { DEFAULT_SAVE_BYTES, MAX_SAVE_DEPTH } from '@toheplay/contract';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { RETENTION_DAYS } from '../src/modules/identity/device-profiles.ts';
import { SAVE_PUSH_POINTS } from '../src/modules/identity/index.ts';
import { SAVES_BODY_LIMIT_BYTES } from '../src/modules/saves/index.ts';
import { createDb, type Database } from '../src/platform/db.ts';
import { DEFAULT_BODY_LIMIT_BYTES } from '../src/platform/http.ts';
import {
  type CallOptions,
  call,
  DEVICE_COOKIE_NAME,
  deleteProfile,
  freshIp,
  type Harness,
  newDevice,
  PROFILES_PATH,
  profileOwner,
  startHarness,
} from './support/identity-harness.ts';
import { BIG_GAME_SAVE_BYTES, PLAYERS_ORIGIN, testSettings } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

let h: Harness;
// The tests' own connections (a held transaction, a watch on pg_locks), on a pool apart from the API's, so the API
// keeps its 4 connections (platform/db.ts) to itself.
let helper: Database;

beforeAll(async () => {
  h = await startHarness();
  helper = createDb(h.container.getConnectionUri(), silentLogger, {
    max: 4,
    idleTimeoutMillis: 1_000,
    statementTimeoutMillis: undefined,
  });
});

afterAll(async () => {
  await helper?.destroy();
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

// A request body of `bytes` bytes that counts what was read of it. It produces nothing until a reader asks (high-water
// mark 0), so `read()` is 0 for a body nobody touched.
function trackedBody(bytes: number): { readonly stream: ReadableStream<Uint8Array>; read(): number } {
  const chunk = new TextEncoder().encode('x'.repeat(64 * 1024));
  let read = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (read >= bytes) {
          controller.close();
          return;
        }
        const next = chunk.subarray(0, Math.min(chunk.length, bytes - read));
        read += next.length;
        controller.enqueue(next);
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, read: () => read };
}

// A POST through the whole app with a raw body. A string body carries its Content-Length, as a browser sends it; a
// stream carries `contentLength` when given, and is chunked otherwise.
async function rawPost(
  path: string,
  body: string | ReadableStream<Uint8Array>,
  options: {
    readonly cookie?: string | undefined;
    readonly contentLength?: number;
    readonly transferEncoding?: string;
  } = {},
): Promise<{ status: number; body: unknown }> {
  const headers = new Headers({
    origin: PLAYERS_ORIGIN,
    'content-type': 'application/json',
    'x-forwarded-for': freshIp(),
  });
  if (options.cookie !== undefined) headers.set('cookie', `${DEVICE_COOKIE_NAME}=${options.cookie}`);
  const contentLength = typeof body === 'string' ? Buffer.byteLength(body, 'utf8') : options.contentLength;
  if (contentLength !== undefined) headers.set('content-length', String(contentLength));
  if (options.transferEncoding !== undefined) headers.set('transfer-encoding', options.transferEncoding);
  const init = { method: 'POST', headers, body, duplex: 'half' } as RequestInit;
  const response = await h.app.http.request(path, init, { incoming: { socket: { remoteAddress: '127.0.0.1' } } });
  const text = await response.text();
  return { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
}

// The points the push limit holds for a profile; 0 when it never took one.
async function pushPointsTaken(profileId: string): Promise<number> {
  const { rows } = await sql<{ points: number }>`
    select points from identity.rate_limits where key = ${`save_push:${profileId}`}`.execute(h.db);
  return rows[0]?.points ?? 0;
}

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

  it('answers a replay of the stored data with 200 and its revision, whatever the base, and stores nothing', async () => {
    const { profileId, cookie } = await player();
    const first = { level: 1, name: 'Tò He' };
    expect((await push(profileId, cookie, { baseRevision: null, data: first })).body).toMatchObject({ revision: 1 });
    const storedAt = h.now().toISOString();
    h.advance(1);
    // The answer of the first push was lost: the device sends it again with its null base.
    const lost = await push(profileId, cookie, { baseRevision: null, data: first });
    expect(lost).toMatchObject({ status: 200, body: { revision: 1, updatedAt: storedAt } });

    const second = { level: 2, name: 'Tò He' };
    expect((await push(profileId, cookie, { baseRevision: 1, data: second })).body).toMatchObject({ revision: 2 });
    // The answer of a numbered push was lost: the same push again, on its old base.
    for (const baseRevision of [1, 2, null, 7]) {
      const again = await push(profileId, cookie, { baseRevision, data: second });
      expect(again, `base ${baseRevision}`).toMatchObject({ status: 200, body: { revision: 2 } });
    }
    // Other whitespace is the same data; the server compares what it stores.
    const spaced = await push(profileId, cookie, '{ "baseRevision": 1, "data": { "level": 2, "name": "Tò He" } }');
    expect(spaced).toMatchObject({ status: 200, body: { revision: 2 } });
    const rows = await rowsOf(profileId);
    expect(rows).toEqual([{ game_id: 'hello', revision: '2', data: JSON.stringify(second) }]);
    // Every one took a point, as any admitted push does.
    expect(await pushPointsTaken(profileId)).toBe(8);
  });

  it('still answers 409 when the data differs, key order included', async () => {
    const { profileId, cookie } = await player();
    expect((await push(profileId, cookie, { baseRevision: null, data: { a: 1, b: 2 } })).status).toBe(200);
    expect(await push(profileId, cookie, { baseRevision: null, data: { a: 1, b: 3 } })).toMatchObject({
      status: 409,
      body: { error: 'conflict', revision: 1 },
    });
    // The same value with its keys in another order is other data `[A]`.
    expect(await push(profileId, cookie, { baseRevision: null, data: { b: 2, a: 1 } })).toMatchObject({
      status: 409,
      body: { revision: 1 },
    });
    expect((await read(profileId, cookie)).body).toMatchObject({ revision: 1, data: { a: 1, b: 2 } });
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

describe('the order of the push checks (save sync §3.1)', () => {
  const tooBig = SAVES_BODY_LIMIT_BYTES + 1;

  it('answers 404 to a stranger and for an unknown game before the body is parsed, and takes no point', async () => {
    const owner = await player();
    const stranger = await player();
    // Not JSON: a parse would answer 400, so 404 shows the resolver and the game check ran first.
    const malformed = '{"baseRevision":';
    for (const [cookie, gameId] of [
      [stranger.cookie, 'hello'],
      [undefined, 'hello'],
      [owner.cookie, 'not-a-game'],
    ] as const) {
      const refused = await rawPost(savePath(owner.profileId, gameId), malformed, { cookie });
      expect(refused, `${cookie === owner.cookie ? 'owner' : 'stranger'} ${gameId}`).toEqual({
        status: 404,
        body: { error: 'not_found' },
      });
      // The body is not even read.
      const body = trackedBody(1024);
      const announced = await rawPost(savePath(owner.profileId, gameId), body.stream, { cookie, contentLength: 1024 });
      expect(announced.status).toBe(404);
      expect(body.read()).toBe(0);
    }
    expect(await pushPointsTaken(owner.profileId)).toBe(0);
    expect(await rowsOf(owner.profileId)).toEqual([]);
  });

  it('answers 413 to a body over the limit on its Content-Length, from anyone, unread, and takes no point', async () => {
    const owner = await player();
    const stranger = await player();
    for (const [cookie, gameId] of [
      [owner.cookie, 'big'],
      [stranger.cookie, 'big'],
      [undefined, 'big'],
      [owner.cookie, 'not-a-game'],
    ] as const) {
      const announced = trackedBody(tooBig);
      const byHeader = await rawPost(savePath(owner.profileId, gameId), announced.stream, {
        cookie,
        contentLength: tooBig,
      });
      expect(byHeader).toEqual({ status: 413, body: { error: 'too_large' } });
      expect(announced.read()).toBe(0);
    }
    expect(await pushPointsTaken(owner.profileId)).toBe(0);
    expect(await rowsOf(owner.profileId)).toEqual([]);
  });

  it('answers 411 to a push without Content-Length, from anyone, before any byte is read, and takes no point', async () => {
    const owner = await player();
    const stranger = await player();
    for (const [cookie, gameId, bytes] of [
      [owner.cookie, 'hello', 64],
      [owner.cookie, 'big', 2 * 1024 * 1024],
      [stranger.cookie, 'big', 2 * 1024 * 1024],
      [undefined, 'hello', 64],
      [owner.cookie, 'not-a-game', 64],
    ] as const) {
      const chunked = trackedBody(bytes);
      const refused = await rawPost(savePath(owner.profileId, gameId), chunked.stream, { cookie });
      expect(refused, `${gameId} ${bytes}`).toEqual({ status: 411, body: { error: 'length_required' } });
      expect(chunked.read()).toBe(0);
    }
    // Content-Length beside Transfer-Encoding is chunked too.
    const both = trackedBody(64);
    const mixed = await rawPost(savePath(owner.profileId), both.stream, {
      cookie: owner.cookie,
      contentLength: 64,
      transferEncoding: 'chunked',
    });
    expect(mixed).toEqual({ status: 411, body: { error: 'length_required' } });
    expect(both.read()).toBe(0);
    expect(await pushPointsTaken(owner.profileId)).toBe(0);
    expect(await rowsOf(owner.profileId)).toEqual([]);
  });

  it('takes a body of exactly the limit through to the checks after it', async () => {
    const { profileId, cookie } = await player();
    // SAVES_BODY_LIMIT_BYTES of valid JSON whose save is over the big game's budget: 413 from the budget check, after
    // one point was taken, shows the body passed the limit.
    const envelope = '{"baseRevision":null,"data":""}';
    const body = `{"baseRevision":null,"data":"${'x'.repeat(SAVES_BODY_LIMIT_BYTES - envelope.length)}"}`;
    expect(body.length).toBe(SAVES_BODY_LIMIT_BYTES);
    const pushed = await rawPost(savePath(profileId, 'big'), body, { cookie, contentLength: body.length });
    expect(pushed).toEqual({ status: 413, body: { error: 'too_large' } });
    expect(await pushPointsTaken(profileId)).toBe(1);
  });

  it('fails closed with 503 when the push limit cannot be checked, and stores nothing', async () => {
    const { profileId, cookie } = await player();
    const spy = vi
      .spyOn(h.app.identity, 'limitSavePush')
      .mockResolvedValueOnce({ kind: 'unavailable', error: new Error('store unreachable') });
    try {
      const refused = await push(profileId, cookie, { baseRevision: null, data: 1 });
      expect(refused).toMatchObject({ status: 503, body: { error: 'unavailable' } });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
    expect(await rowsOf(profileId)).toEqual([]);
    expect((await push(profileId, cookie, { baseRevision: null, data: 1 })).status).toBe(200);
  });

  it('answers a malformed profile id with 400 on a read and 404 on a push', async () => {
    const { cookie } = await player();
    for (const id of ['not-a-uuid', '00000000-0000-0000-0000-000000000000', `${randomUUID()}x`]) {
      expect(await list(id, cookie), id).toMatchObject({ status: 400, body: { error: 'invalid_request' } });
      expect(await read(id, cookie), id).toMatchObject({ status: 400, body: { error: 'invalid_request' } });
      expect(await push(id, cookie, { baseRevision: null, data: 1 }), id).toMatchObject({
        status: 404,
        body: { error: 'not_found' },
      });
    }
  });

  it("does not widen other routes' body limit", async () => {
    const { cookie } = await player();
    const overDefault = DEFAULT_BODY_LIMIT_BYTES + 1;
    // An identity route, and a path that only starts like the save routes.
    for (const path of [PROFILES_PATH, '/api/saves', '/api/savesx/a/b']) {
      const announced = trackedBody(overDefault);
      expect(await rawPost(path, announced.stream, { cookie, contentLength: overDefault }), path).toEqual({
        status: 413,
        body: { error: 'too_large' },
      });
      expect(announced.read()).toBe(0);
    }
    const streamed = trackedBody(overDefault);
    expect(await rawPost(PROFILES_PATH, streamed.stream, { cookie })).toEqual({
      status: 413,
      body: { error: 'too_large' },
    });
    expect(streamed.read()).toBeLessThan(SAVES_BODY_LIMIT_BYTES);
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

describe('a statement timeout', () => {
  // A second app on the same database, with a 200 ms statement_timeout, and a helper transaction that holds the lock
  // a request needs: the request's statement is cancelled (SQLSTATE 57014).
  async function withHeldLock(lock: ReturnType<typeof sql>, run: () => Promise<void>): Promise<void> {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let holding = () => {};
    const held = new Promise<void>((resolve) => {
      holding = resolve;
    });
    const holder = helper.connection().execute(async (conn) => {
      await sql`begin`.execute(conn);
      await lock.execute(conn);
      holding();
      await released;
      await sql`rollback`.execute(conn);
    });
    await held;
    try {
      await run();
    } finally {
      release();
      await holder;
    }
  }

  it('answers 503 unavailable on a push and on an identity route, and stores nothing', async () => {
    const { profileId, cookie } = await player();
    const db = createDb(h.container.getConnectionUri(), silentLogger, {
      max: 2,
      idleTimeoutMillis: 1_000,
      statementTimeoutMillis: 200,
    });
    try {
      const app = buildApp({ db, logger: silentLogger, settings: testSettings, clock: h.now });
      await withHeldLock(sql`select pg_advisory_xact_lock(hashtextextended(${`saves:${profileId}`}, 0))`, async () => {
        const pushed = await call(app, 'POST', savePath(profileId), { baseRevision: null, data: 1 }, { cookie });
        expect(pushed).toMatchObject({ status: 503, body: { error: 'unavailable' } });
      });
      expect(await rowsOf(profileId)).toEqual([]);

      const deviceId = await profileOwner(h.db, profileId);
      await withHeldLock(sql`select id from identity.devices where id = ${deviceId} for update`, async () => {
        expect(await deleteProfile(app, profileId, cookie)).toMatchObject({
          status: 503,
          body: { error: 'unavailable' },
        });
      });
      expect(await profileOwner(h.db, profileId)).toBe(deviceId);
    } finally {
      await db.destroy();
    }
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
    const holder = helper.connection().execute(async (conn) => {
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
  const { rows } = await sql<{ n: string }>`select count(*) as n from pg_locks where not granted`.execute(helper);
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
