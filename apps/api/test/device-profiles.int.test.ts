// Identity spec §10, the [M0] integration tests of device profiles, against a throwaway PostgreSQL.
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RETENTION_DAYS } from '../src/modules/identity/device-profiles.ts';
import { DEVICE_CREATION_POINTS, PROFILE_CHURN_POINTS } from '../src/modules/identity/limiter.ts';
import {
  type CallResult,
  call,
  count,
  createProfile,
  DEVICE_COOKIE_NAME,
  deleteProfile,
  type Harness,
  listProfiles,
  newDevice,
  PROFILES_PATH,
  profileOwner,
  startHarness,
} from './support/identity-harness.ts';
import { PLAYERS_ORIGIN } from './support/settings.ts';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});

afterAll(async () => {
  await h?.stop();
});

const NINETY_DAYS_SECONDS = 90 * 86_400;

async function deviceIdOf(credentialProfile: string): Promise<string> {
  const owner = await profileOwner(h.db, credentialProfile);
  if (typeof owner !== 'string') throw new Error('profile has no device');
  return owner;
}

function resolverRoute() {
  // A route of "another module" that acts as a profile through the resolver, as K11's saves will.
  h.app.http.post('/test/act/:profileId', async (c) => {
    const resolved = await h.app.identity.resolveProfile(c, c.req.param('profileId'));
    return c.json(resolved, 200);
  });
}

describe('device-profiles.int', () => {
  beforeAll(() => {
    resolverRoute();
  });

  it("creates a device and a profile with the client's UUIDv4 on first call and sets __Host-tohe_dev; refuses an id that is not a UUIDv4", async () => {
    const devicesBefore = await count(h.db, 'devices');
    const profileId = randomUUID();

    const created = await createProfile(
      h.app,
      profileId,
      {},
      { name: '  Be\u0301\u200d Na\u0000\u200f  ', avatar: 'avatar-3' },
    );
    expect(created.status).toBe(201);
    // NFC, controls and bidi controls stripped, U+200D kept, trimmed (§3.3).
    expect(created.body).toEqual({ profileId, name: 'B\u00e9\u200d Na', avatar: 'avatar-3' });
    expect(created.setDevice).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await count(h.db, 'devices')).toBe(devicesBefore + 1);
    expect(await profileOwner(h.db, profileId)).toEqual(expect.any(String));

    const listed = await listProfiles(h.app, created.setDevice);
    expect(listed.body).toEqual({ profiles: [{ profileId, name: 'B\u00e9\u200d Na', avatar: 'avatar-3' }] });

    // An empty name gets a suggested one (I6) and an avatar from the closed set (I5).
    const suggested = await createProfile(h.app, randomUUID(), { cookie: created.setDevice }, { name: ' \u202e ' });
    expect(suggested.status).toBe(201);
    expect(suggested.body).toMatchObject({ name: expect.stringMatching(/^Người chơi \d{4}$/) });
    expect((suggested.body as { avatar: string }).avatar).toMatch(/^avatar-[1-8]$/);

    const notV4 = [
      'not-a-uuid',
      '6ba7b810-9dad-11d1-80b4-00c04fd430c8', // version 1
      '00000000-0000-0000-0000-000000000000',
      `${randomUUID()}0`,
      randomUUID().replace(/-/g, ''),
    ];
    for (const bad of notV4) {
      const refused = await createProfile(h.app, bad);
      expect(refused.status, bad).toBe(400);
      expect(refused.body).toEqual({ error: 'invalid_request' });
      expect(refused.setDevice).toBeUndefined();
    }
    const badAvatar = await createProfile(h.app, randomUUID(), {}, { avatar: 'avatar-9' });
    expect(badAvatar.status).toBe(400);
    const longName = await createProfile(h.app, randomUUID(), {}, { name: 'a'.repeat(65) });
    expect(longName).toMatchObject({ status: 400, body: { error: 'invalid_name' } });
    const loneSurrogate = await createProfile(h.app, randomUUID(), {}, { name: 'a\ud800b' });
    expect(loneSurrogate).toMatchObject({ status: 400, body: { error: 'invalid_name' } });
    // Every refusal came before a device row was made.
    expect(await count(h.db, 'devices')).toBe(devicesBefore + 1);
  });

  it('refuses a sixth profile per device, also under 10 concurrent requests', async () => {
    const first = randomUUID();
    const cookie = await newDevice(h.app, first);
    for (let i = 0; i < 4; i += 1) expect((await createProfile(h.app, randomUUID(), { cookie })).status).toBe(201);
    const sixth = await createProfile(h.app, randomUUID(), { cookie });
    expect(sixth).toMatchObject({ status: 409, body: { error: 'device_full' } });

    // A fresh device, then 10 creates at once: exactly 4 more fit beside the first.
    const other = await newDevice(h.app, randomUUID());
    const results = await Promise.all(
      Array.from({ length: 10 }, () => createProfile(h.app, randomUUID(), { cookie: other })),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(4);
    expect(statuses.filter((s) => s === 409)).toHaveLength(6);
    for (const r of results.filter((x) => x.status === 409)) expect(r.body).toEqual({ error: 'device_full' });
    expect((await listProfiles(h.app, other)).body).toMatchObject({ profiles: expect.any(Array) });
    expect(((await listProfiles(h.app, other)).body as { profiles: unknown[] }).profiles).toHaveLength(5);
  });

  it("answers not_found for another device's profile id", async () => {
    const mine = randomUUID();
    const theirs = randomUUID();
    const myCookie = await newDevice(h.app, mine);
    const theirCookie = await newDevice(h.app, theirs);

    const act = await call(h.app, 'POST', `/api/test/act/${theirs}`, {}, { cookie: myCookie });
    expect(act).toMatchObject({ status: 404, body: { error: 'not_found' } });
    const del = await deleteProfile(h.app, theirs, myCookie);
    expect(del).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect(await profileOwner(h.db, theirs)).toBe(await deviceIdOf(theirs));
    const list = (await listProfiles(h.app, myCookie)).body as { profiles: { profileId: string }[] };
    expect(list.profiles.map((p) => p.profileId)).toEqual([mine]);

    const own = await call(h.app, 'POST', `/api/test/act/${theirs}`, {}, { cookie: theirCookie });
    expect(own).toMatchObject({ status: 200, body: { profileId: theirs, deviceId: await deviceIdOf(theirs) } });
  });

  it('answers not_found without a device cookie or with a forged one', async () => {
    const profileId = randomUUID();
    await newDevice(h.app, profileId);
    const forged = randomBytes(32).toString('base64url');
    for (const cookie of [undefined, forged, 'short', `${forged}x`]) {
      const act = await call(h.app, 'POST', `/api/test/act/${profileId}`, {}, { cookie });
      expect(act, String(cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
      const del = await deleteProfile(h.app, profileId, cookie);
      expect(del, String(cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    }
    const malformedId = await call(h.app, 'POST', '/api/test/act/not-a-uuid', {}, {});
    expect(malformedId.status).toBe(404);
    expect(await profileOwner(h.db, profileId)).toEqual(expect.any(String));

    // The list without a valid cookie is empty and creates no device (I1).
    const devices = await count(h.db, 'devices');
    for (const cookie of [undefined, forged]) {
      const list = await listProfiles(h.app, cookie);
      expect(list).toMatchObject({ status: 200, body: { profiles: [] } });
      expect(list.setDevice).toBeUndefined();
    }
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('retention deletes profiles unused and devices unseen for 90 days, retires their ids and emits identity.profile_deleted for each', async () => {
    await h.outbox.dispatchOnce();
    h.deleted.length = 0;
    const unused = randomUUID();
    const used = randomUUID();
    const d1 = await newDevice(h.app, unused);
    expect((await createProfile(h.app, used, { cookie: d1 })).status).toBe(201);
    const onStale = randomUUID();
    const d2 = await newDevice(h.app, onStale);
    const d2Id = await deviceIdOf(onStale);

    h.advance(60);
    expect((await call(h.app, 'POST', `/api/test/act/${used}`, {}, { cookie: d1 })).status).toBe(200);
    h.advance(RETENTION_DAYS - 60 + 1);

    const result = await h.app.identity.runRetention();
    expect(result.profiles).toBeGreaterThanOrEqual(2);
    expect(await profileOwner(h.db, unused)).toBeUndefined();
    expect(await profileOwner(h.db, onStale)).toBeUndefined();
    expect(await profileOwner(h.db, used)).toEqual(expect.any(String));
    const { rows: devices } = await sql<{ id: string }>`
      select id from identity.devices where id = ${d2Id}`.execute(h.db);
    expect(devices).toEqual([]);
    const { rows: retired } = await sql<{ value: string }>`
      select value from identity.retired_ids where kind = 'profile_id' and value in (${unused}, ${onStale}, ${used})
      order by value`.execute(h.db);
    expect(retired.map((r) => r.value).sort()).toEqual([unused, onStale].sort());

    await h.outbox.dispatchOnce();
    expect(h.deleted).toEqual(expect.arrayContaining([unused, onStale]));
    expect(h.deleted).not.toContain(used);
    // One event per profile, stored once per subscriber (the saves module and the recorder).
    const { rows: events } = await sql<{ n: string }>`
      select count(distinct event_id) as n from identity.outbox
      where type = 'identity.profile_deleted' and payload->>'profileId' in (${unused}, ${onStale})`.execute(h.db);
    expect(Number(events[0]?.n)).toBe(2);

    // The device that comes back with its old local profile gets a new device and profile_id_taken (§4.1 step 10).
    const back = await createProfile(h.app, onStale, { cookie: d2 });
    expect(back).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    expect(back.setDevice).toBeDefined();
  });

  it('keeps a profile used only through the resolver on day 89 at the retention run of day 91, and renews the cookie Max-Age', async () => {
    const kept = randomUUID();
    const cookie = await newDevice(h.app, kept);
    const control = randomUUID();
    await newDevice(h.app, control);

    h.advance(89);
    const used = await call(h.app, 'POST', `/api/test/act/${kept}`, {}, { cookie });
    expect(used.status).toBe(200);
    expect(used.setDevice).toBe(cookie);
    expect(used.setCookieLine).toContain(`Max-Age=${NINETY_DAYS_SECONDS}`);
    // At most once per 24 h: a second use the same day writes nothing and sets no cookie.
    const again = await call(h.app, 'POST', `/api/test/act/${kept}`, {}, { cookie });
    expect(again.status).toBe(200);
    expect(again.setCookieLine).toBeUndefined();

    h.advance(2);
    await h.app.identity.runRetention();
    expect(await profileOwner(h.db, kept)).toEqual(expect.any(String));
    expect(await profileOwner(h.db, control)).toBeUndefined();
  });

  it('limits device creation per IP and per IPv6 /64', async () => {
    const ip = '203.0.113.7';
    for (let i = 0; i < DEVICE_CREATION_POINTS; i += 1) {
      expect((await createProfile(h.app, randomUUID(), { forwardedFor: ip })).status).toBe(201);
    }
    const devices = await count(h.db, 'devices');
    const limited = await createProfile(h.app, randomUUID(), { forwardedFor: ip });
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({ error: 'try_later', retryAfter: expect.any(Number) });
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(limited.setDevice).toBeUndefined();
    expect(await count(h.db, 'devices')).toBe(devices);
    // A request with a valid cookie creates no device and is not limited.
    const cookie = await newDevice(h.app, randomUUID());
    expect((await createProfile(h.app, randomUUID(), { forwardedFor: ip, cookie })).status).toBe(201);
    // Only the trusted entry counts: a forged entry on its left does not move the key.
    const forged = await createProfile(h.app, randomUUID(), { forwardedFor: `198.51.100.1, ${ip}` });
    expect(forged.status).toBe(429);
    expect((await createProfile(h.app, randomUUID(), { forwardedFor: '203.0.113.8' })).status).toBe(201);

    for (let i = 0; i < DEVICE_CREATION_POINTS; i += 1) {
      const address = `2001:db8:1:2:${(i + 1).toString(16)}::${(i + 7).toString(16)}`;
      expect((await createProfile(h.app, randomUUID(), { forwardedFor: address })).status).toBe(201);
    }
    const sameSlash64 = await createProfile(h.app, randomUUID(), { forwardedFor: '2001:db8:1:2:ffff:ffff:ffff:ffff' });
    expect(sameSlash64.status).toBe(429);
    const nextSlash64 = await createProfile(h.app, randomUUID(), { forwardedFor: '2001:db8:1:3::1' });
    expect(nextSlash64.status).toBe(201);
  });

  it('a replayed create from the same device is idempotent; an id owned by another device or an account, an alias or a retired id answers 409 and is never re-owned', async () => {
    const profileId = randomUUID();
    const first = await createProfile(h.app, profileId, {}, { name: 'Mai', avatar: 'avatar-2' });
    const cookie = first.setDevice;
    const replay = await createProfile(h.app, profileId, { cookie }, { name: 'Other', avatar: 'avatar-5' });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    expect(((await listProfiles(h.app, cookie)).body as { profiles: unknown[] }).profiles).toHaveLength(1);

    // Owned by another device.
    const owner = await deviceIdOf(profileId);
    const other = await newDevice(h.app, randomUUID());
    const taken = await createProfile(h.app, profileId, { cookie: other });
    expect(taken).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    const fresh = await createProfile(h.app, profileId);
    expect(fresh).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    expect(await profileOwner(h.db, profileId)).toBe(owner);

    // Owned by an account. M0 has no accounts: the test lifts the temporary CHECK of §3.11 to write such a row.
    const accountProfile = randomUUID();
    await sql`alter table identity.profiles drop constraint profiles_no_accounts_yet`.execute(h.db);
    try {
      await sql`
        insert into identity.profiles (id, account_id, public_id, name, avatar, created_at, last_used_at)
        values (${accountProfile}, ${randomUUID()}, '123456789018', 'Acc', 'avatar-1', now(), now())`.execute(h.db);
      const onAccount = await createProfile(h.app, accountProfile, { cookie });
      expect(onAccount).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
      const { rows } = await sql<{ device_id: string | null; account_id: string | null }>`
        select device_id, account_id from identity.profiles where id = ${accountProfile}`.execute(h.db);
      expect(rows[0]).toMatchObject({ device_id: null, account_id: expect.any(String) });
    } finally {
      await sql`delete from identity.profiles where id = ${accountProfile}`.execute(h.db);
      await sql`
        alter table identity.profiles add constraint profiles_no_accounts_yet check (account_id is null)`.execute(h.db);
    }

    // Aliases (§3.4) do not exist in M0; the check is added with that table.

    // Retired: deleted by its device, then created again from the same device and from another.
    const deleted = await deleteProfile(h.app, profileId, cookie);
    expect(deleted.status).toBe(204);
    expect(await profileOwner(h.db, profileId)).toBeUndefined();
    for (const again of [cookie, other, undefined]) {
      const recreated = await createProfile(h.app, profileId, { cookie: again });
      expect(recreated).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    }
    expect(await profileOwner(h.db, profileId)).toBeUndefined();
    const deletedAgain = await deleteProfile(h.app, profileId, cookie);
    expect(deletedAgain.status).toBe(404);
  });

  it('__Host-tohe_dev has Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain; M0 POSTs without JSON, with an Origin other than the configured one, or with cross-site Sec-Fetch-Site answer 403', async () => {
    const created = await createProfile(h.app, randomUUID());
    const line = created.setCookieLine ?? '';
    const attributes = line.split(';').map((part) => part.trim());
    expect(attributes[0]?.startsWith(`${DEVICE_COOKIE_NAME}=`)).toBe(true);
    expect(attributes).toEqual(
      expect.arrayContaining(['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${NINETY_DAYS_SECONDS}`]),
    );
    expect(attributes.some((a) => a.toLowerCase().startsWith('domain'))).toBe(false);

    const devices = await count(h.db, 'devices');
    const refusals: CallResult[] = [
      await createProfile(h.app, randomUUID(), { contentType: null }),
      await createProfile(h.app, randomUUID(), { contentType: 'text/plain' }),
      await createProfile(h.app, randomUUID(), { contentType: 'application/x-www-form-urlencoded' }),
      await createProfile(h.app, randomUUID(), { origin: null }),
      await createProfile(h.app, randomUUID(), { origin: 'https://evil.example' }),
      await createProfile(h.app, randomUUID(), { origin: 'https://games.toheplay.localhost:8443' }),
      await createProfile(h.app, randomUUID(), { origin: `${PLAYERS_ORIGIN}/` }),
      await createProfile(h.app, randomUUID(), { origin: 'null' }),
      await createProfile(h.app, randomUUID(), { secFetchSite: 'cross-site' }),
      await createProfile(h.app, randomUUID(), { secFetchSite: 'same-site' }),
      await createProfile(h.app, randomUUID(), { secFetchSite: 'none' }),
      await call(h.app, 'POST', `${PROFILES_PATH}/${randomUUID()}/delete`, {}, { origin: 'https://evil.example' }),
    ];
    for (const refusal of refusals) {
      expect(refusal).toMatchObject({ status: 403, body: { error: 'forbidden' } });
      expect(refusal.setDevice).toBeUndefined();
    }
    expect(await count(h.db, 'devices')).toBe(devices);

    const sameOrigin = await createProfile(h.app, randomUUID(), { secFetchSite: 'same-origin' });
    expect(sameOrigin.status).toBe(201);
    const charset = await createProfile(h.app, randomUUID(), { contentType: 'application/json; charset=utf-8' });
    expect(charset.status).toBe(201);

    // No CORS preflight is answered.
    const preflight = await call(h.app, 'OPTIONS', PROFILES_PATH, undefined, {});
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    expect(preflight.status).toBe(404);
  });

  it('answers 413 to a body over the limit before parsing it', async () => {
    const devices = await count(h.db, 'devices');
    const big = JSON.stringify({ profileId: randomUUID(), name: 'x'.repeat(17 * 1024) });
    const response = await call(h.app, 'POST', PROFILES_PATH, big);
    expect(response).toMatchObject({ status: 413, body: { error: 'too_large' } });
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('answers 503 on identity routes that need the limiter when its store is unreachable', async () => {
    const kept = randomUUID();
    const cookie = await newDevice(h.app, kept);
    const devices = await count(h.db, 'devices');
    await sql`alter table identity.rate_limits rename to rate_limits_away`.execute(h.db);
    try {
      const refused = await createProfile(h.app, randomUUID());
      expect(refused).toMatchObject({ status: 503, body: { error: 'unavailable' } });
      expect(refused.setDevice).toBeUndefined();
      expect(await count(h.db, 'devices')).toBe(devices);
      // The profile-churn limit on a known device fails closed too, and changes nothing.
      const onDevice = randomUUID();
      expect(await createProfile(h.app, onDevice, { cookie })).toMatchObject({ status: 503 });
      expect(await profileOwner(h.db, onDevice)).toBeUndefined();
      expect(await deleteProfile(h.app, kept, cookie)).toMatchObject({ status: 503, body: { error: 'unavailable' } });
      expect(await profileOwner(h.db, kept)).toEqual(expect.any(String));
      // A replay needs no point, so it still answers.
      expect((await createProfile(h.app, kept, { cookie })).status).toBe(200);
    } finally {
      await sql`alter table identity.rate_limits_away rename to rate_limits`.execute(h.db);
    }
    expect((await createProfile(h.app, randomUUID())).status).toBe(201);
  });

  it('delete removes the profile at once, retires its id and emits identity.profile_deleted', async () => {
    await h.outbox.dispatchOnce();
    h.deleted.length = 0;
    const profileId = randomUUID();
    const cookie = await newDevice(h.app, profileId);
    expect((await deleteProfile(h.app, profileId, cookie)).status).toBe(204);
    const { rows } = await sql<{ n: string }>`
      select count(*) as n from identity.retired_ids where value = ${profileId}`.execute(h.db);
    expect(Number(rows[0]?.n)).toBe(1);
    await h.outbox.dispatchOnce();
    expect(h.deleted).toEqual([profileId]);
    expect((await listProfiles(h.app, cookie)).body).toEqual({ profiles: [] });
  });

  it('limits profile churn per device: creates and deletes that change a row, not replays', async () => {
    const first = randomUUID();
    const cookie = await newDevice(h.app, first); // 1 point
    for (let i = 0; i < (PROFILE_CHURN_POINTS - 2) / 2; i += 1) {
      const id = randomUUID();
      expect((await createProfile(h.app, id, { cookie })).status).toBe(201);
      expect((await deleteProfile(h.app, id, cookie)).status).toBe(204);
    }
    const last = randomUUID();
    expect((await createProfile(h.app, last, { cookie })).status).toBe(201); // point 30
    expect((await createProfile(h.app, last, { cookie })).status).toBe(200); // a replay takes none

    const deleteRefused = await deleteProfile(h.app, last, cookie);
    expect(deleteRefused).toMatchObject({ status: 429, body: { error: 'try_later', retryAfter: expect.any(Number) } });
    expect(Number(deleteRefused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await profileOwner(h.db, last)).toEqual(expect.any(String));
    const createRefused = await createProfile(h.app, randomUUID(), { cookie });
    expect(createRefused).toMatchObject({ status: 429, body: { error: 'try_later' } });
    expect(((await listProfiles(h.app, cookie)).body as { profiles: unknown[] }).profiles).toHaveLength(2);
    // Another device is not affected.
    const other = await newDevice(h.app, randomUUID());
    expect((await createProfile(h.app, randomUUID(), { cookie: other })).status).toBe(201);
  });

  it('a delete and a create of the same profile id from two devices at once: the id ends retired, never re-owned', async () => {
    const other = await newDevice(h.app, randomUUID());
    for (let round = 0; round < 10; round += 1) {
      const profileId = randomUUID();
      const owner = await newDevice(h.app, profileId);
      const [deleted, created] = await Promise.all([
        deleteProfile(h.app, profileId, owner),
        createProfile(h.app, profileId, { cookie: other }),
      ]);
      expect(deleted.status, `round ${round}`).toBe(204);
      expect(created, `round ${round}`).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
      expect(await profileOwner(h.db, profileId)).toBeUndefined();
      const { rows } = await sql<{ n: string }>`
        select count(*) as n from identity.retired_ids where value = ${profileId}`.execute(h.db);
      expect(Number(rows[0]?.n)).toBe(1);
    }
  });

  it('answers with Cache-Control: no-store', async () => {
    const created = await createProfile(h.app, randomUUID());
    expect(created.headers.get('cache-control')).toBe('no-store');
    const listed = await listProfiles(h.app, created.setDevice);
    expect(listed.headers.get('cache-control')).toBe('no-store');
  });
});
