// Identity spec §10: T-03, T-04, T-06 and T-12, plus K8's checks that still apply (the body limit, Cache-Control) and
// the K8b migration's refusal over K8 rows (§3.9), against a throwaway PostgreSQL.
import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { identityMigrations } from '../src/modules/identity/index.ts';
import { K8_ROWS_REFUSAL } from '../src/modules/identity/migrations/2026-12-13-001-private-identity.ts';
import { RETENTION_DAYS } from '../src/modules/identity/profiles.ts';
import { createDb, MIGRATE_DB_POOL } from '../src/platform/db.ts';
import { MigrationError, runMigrations } from '../src/platform/migrations.ts';
import {
  type CallResult,
  call,
  count,
  createLinkCode,
  DEVICE_COOKIE_NAME,
  devicesOf,
  getMe,
  type Harness,
  LINK_CODES_PATH,
  ME_PATH,
  newPlayer,
  newUsername,
  profileExists,
  REDEEM_PATH,
  redeem,
  redeemLinkCode,
  startHarness,
} from './support/identity-harness.ts';
import { PLAYERS_ORIGIN } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
  // A route of "another module" that acts as a profile through the resolver, as the saves module does. Added before
  // the first request, while the router can still take routes.
  h.app.http.post('/test/act/:profileId', async (c) => {
    const resolved = await h.app.identity.resolveProfile(c, c.req.param('profileId'));
    return c.json(resolved, 200);
  });
});

afterAll(async () => {
  await h?.stop();
});

beforeEach(async () => {
  await h.owner.resetLimits();
});

const NINETY_DAYS_SECONDS = 90 * 86_400;

function act(profileId: string, cookie: string | undefined) {
  return call(h.app, 'POST', `/api/test/act/${profileId}`, {}, { cookie });
}

describe('identity.int', () => {
  it("answers not_found for another profile's id", async () => {
    const mine = await newPlayer(h);
    const theirs = await newPlayer(h);

    expect(await act(theirs.profileId, mine.cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    const [theirDevice] = await devicesOf(h.db, theirs.profileId);
    expect(await act(theirs.profileId, theirs.cookie)).toMatchObject({
      status: 200,
      body: { profileId: theirs.profileId, deviceId: theirDevice },
    });
    // The id is compared in lower case, as stored.
    expect((await act(mine.profileId.toUpperCase(), mine.cookie)).status).toBe(200);
  });

  it('answers not_found without a device cookie or with a forged one', async () => {
    const player = await newPlayer(h);
    const forged = randomBytes(32).toString('base64url');
    for (const cookie of [undefined, forged, 'short', `${forged}x`, '']) {
      expect(await act(player.profileId, cookie), String(cookie)).toMatchObject({
        status: 404,
        body: { error: 'not_found' },
      });
      expect(await getMe(h.app, cookie), String(cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    }
    for (const id of ['not-a-uuid', '00000000-0000-0000-0000-000000000000']) {
      expect((await act(id, player.cookie)).status).toBe(404);
    }
    expect(await profileExists(h.db, player.profileId)).toBe(true);
  });

  it('__Host-tohe_dev has Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain; POSTs without JSON, with another Origin or with cross-site Sec-Fetch-Site answer 403', async () => {
    const invite = await h.owner.createInvite();
    const created = await redeem(h.app, { code: invite.code });
    expect(created.status).toBe(201);
    const attributes = (created.setCookieLine ?? '').split(';').map((part) => part.trim());
    expect(attributes[0]?.startsWith(`${DEVICE_COOKIE_NAME}=`)).toBe(true);
    expect(attributes).toEqual(
      expect.arrayContaining(['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${NINETY_DAYS_SECONDS}`]),
    );
    expect(attributes.some((a) => a.toLowerCase().startsWith('domain'))).toBe(false);

    const next = await h.owner.createInvite();
    const devices = await count(h.db, 'devices');
    const refusals: CallResult[] = [
      await redeem(h.app, { code: next.code }, { contentType: null }),
      await redeem(h.app, { code: next.code }, { contentType: 'text/plain' }),
      await redeem(h.app, { code: next.code }, { contentType: 'application/x-www-form-urlencoded' }),
      await redeem(h.app, { code: next.code }, { origin: null }),
      await redeem(h.app, { code: next.code }, { origin: 'https://evil.example' }),
      await redeem(h.app, { code: next.code }, { origin: 'https://game-hello.toheplay.localhost:8443' }),
      await redeem(h.app, { code: next.code }, { origin: `${PLAYERS_ORIGIN}/` }),
      await redeem(h.app, { code: next.code }, { origin: 'null' }),
      await redeem(h.app, { code: next.code }, { secFetchSite: 'cross-site' }),
      await redeem(h.app, { code: next.code }, { secFetchSite: 'same-site' }),
      await redeem(h.app, { code: next.code }, { secFetchSite: 'none' }),
      await call(h.app, 'POST', LINK_CODES_PATH, {}, { cookie: created.setDevice, origin: 'https://evil.example' }),
      await call(h.app, 'POST', '/api/identity/me/delete', { username: 'x' }, { origin: 'https://evil.example' }),
      await call(
        h.app,
        'POST',
        '/api/identity/usernames/check',
        { code: next.code, username: newUsername() },
        { origin: 'https://evil.example' },
      ),
      await call(
        h.app,
        'POST',
        '/api/identity/usernames/check',
        { code: next.code, username: 'abc' },
        { contentType: 'text/plain' },
      ),
      await call(h.app, 'POST', '/api/identity/link-codes/redeem', { code: 'ABCDE-FGHJK' }, { origin: null }),
      await call(
        h.app,
        'POST',
        '/api/identity/link-codes/redeem',
        { code: 'ABCDE-FGHJK' },
        { secFetchSite: 'cross-site' },
      ),
    ];
    for (const refusal of refusals) {
      expect(refusal).toMatchObject({ status: 403, body: { error: 'forbidden' } });
      expect(refusal.setDevice).toBeUndefined();
    }
    expect(await count(h.db, 'devices')).toBe(devices);

    // The code stayed live through every refusal.
    const sameOrigin = await redeem(
      h.app,
      { code: next.code },
      { secFetchSite: 'same-origin', contentType: 'application/json; charset=utf-8' },
    );
    expect(sameOrigin.status).toBe(201);

    // No CORS preflight is answered.
    const preflight = await call(h.app, 'OPTIONS', REDEEM_PATH, undefined, {});
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    expect(preflight.status).toBe(404);
  });

  it('answers 413 to a body over the limit before parsing it', async () => {
    const invite = await h.owner.createInvite();
    const devices = await count(h.db, 'devices');
    const big = JSON.stringify({ code: invite.code, username: newUsername(), pad: 'x'.repeat(17 * 1024) });
    expect(await call(h.app, 'POST', REDEEM_PATH, big)).toMatchObject({ status: 413, body: { error: 'too_large' } });
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('answers with Cache-Control: no-store', async () => {
    const player = await newPlayer(h);
    expect((await getMe(h.app, player.cookie)).headers.get('cache-control')).toBe('no-store');
    expect((await getMe(h.app, undefined)).headers.get('cache-control')).toBe('no-store');
    expect((await call(h.app, 'GET', `${ME_PATH}x`)).headers.get('cache-control')).toBe('no-store');
  });

  it('retention deletes invite codes 30 days and link codes 1 hour after they ended, and nothing earlier', async () => {
    const consumed = await h.owner.createInvite();
    expect((await redeem(h.app, { code: consumed.code })).status).toBe(201);
    const revoked = await h.owner.createInvite();
    await h.owner.revokeInvite(revoked.id);
    const live = await h.owner.createInvite();
    const player = await newPlayer(h);
    const spent = (await createLinkCode(h.app, player.cookie)).body as { code: string };
    expect((await redeemLinkCode(h.app, spent.code)).status).toBe(200);
    expect((await createLinkCode(h.app, (await newPlayer(h)).cookie)).status).toBe(201);

    const codes = async () => (await count(h.db, 'invite_codes')) + (await count(h.db, 'link_codes'));
    const before = await codes();
    h.advance(1);
    // A day on: both link codes ended more than an hour ago (one consumed, one expired); the invites are kept.
    expect((await h.app.identity.runRetention()).codes).toBe(2);
    expect(await codes()).toBe(before - 2);
    // 31 days after the consumed and revoked ones ended, and 24 after the live one expired (it lived 7 days).
    h.advance(30);
    const result = await h.app.identity.runRetention();
    expect(result.codes).toBeGreaterThanOrEqual(2);
    const { rows } = await sql<{ id: string }>`
      select id from tohe_identity.invite_codes where id in (${consumed.id}, ${revoked.id}, ${live.id})`.execute(h.db);
    expect(rows.map((row) => row.id)).toEqual([live.id]);
    h.advance(7);
    await h.app.identity.runRetention();
    expect(await count(h.db, 'invite_codes')).toBe(0);
  });

  // Last: it moves the shared clock past the retention window.
  it('retention deletes profiles unused and devices unseen for 90 days, retires the profile ids and emits identity.profile_deleted for each; a profile used only through the resolver survives', async () => {
    await h.outbox.dispatchOnce();
    h.deleted.length = 0;
    const unused = await newPlayer(h);
    const kept = await newPlayer(h);
    // `kept` on a second device; only that one is used from now on, so the first ages out and the profile stays.
    const [firstDevice] = await devicesOf(h.db, kept.profileId);
    const link = (await createLinkCode(h.app, kept.cookie)).body as { code: string };
    const second = await redeemLinkCode(h.app, link.code);
    const keptCookie = second.setDevice ?? '';
    const secondDevice = (await devicesOf(h.db, kept.profileId)).find((id) => id !== firstDevice);
    expect(secondDevice).toBeDefined();

    h.advance(RETENTION_DAYS - 1);
    const used = await act(kept.profileId, keptCookie);
    expect(used.status).toBe(200);
    // The resolver renews the cookie with a fresh Max-Age, at most once per 24 h.
    expect(used.setDevice).toBe(keptCookie);
    expect(used.setCookieLine).toContain(`Max-Age=${NINETY_DAYS_SECONDS}`);
    const again = await act(kept.profileId, keptCookie);
    expect(again.status).toBe(200);
    expect(again.setCookieLine).toBeUndefined();

    h.advance(2);
    const result = await h.app.identity.runRetention();
    expect(result.profiles).toBeGreaterThanOrEqual(1);
    // The unused profile's device went with it by cascade; kept's first device by the device step.
    expect(result.devices).toBeGreaterThanOrEqual(1);
    expect(await profileExists(h.db, unused.profileId)).toBe(false);
    expect(await devicesOf(h.db, unused.profileId)).toEqual([]);
    expect(await profileExists(h.db, kept.profileId)).toBe(true);
    expect(await devicesOf(h.db, kept.profileId)).toEqual([secondDevice]);
    expect((await getMe(h.app, kept.cookie)).status).toBe(404);
    expect(await getMe(h.app, keptCookie)).toMatchObject({ status: 200, body: { profileId: kept.profileId } });

    const { rows: retired } = await sql<{ value: string }>`
      select value from tohe_identity.retired_ids
      where kind = 'profile_id' and value in (${unused.profileId}, ${kept.profileId})`.execute(h.db);
    expect(retired.map((r) => r.value)).toEqual([unused.profileId]);
    await h.outbox.dispatchOnce();
    expect(h.deleted).toContain(unused.profileId);
    expect(h.deleted).not.toContain(kept.profileId);
    const { rows: events } = await sql<{ n: string }>`
      select count(distinct event_id) as n from tohe_identity.outbox
      where type = 'identity.profile_deleted' and payload->>'profileId' = ${unused.profileId}`.execute(h.db);
    expect(Number(events[0]?.n)).toBe(1);

    // The device that comes back with its retired id gets profile_id_taken from a new invite.
    const invite = await h.owner.createInvite();
    const back = await redeem(h.app, { code: invite.code, profileId: unused.profileId }, { cookie: unused.cookie });
    expect(back).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
  });
});

describe('identity migration 2026-12-13-001-private-identity', () => {
  it('refuses to run over K8 rows, then applies once they are gone and deletes the IP-keyed limiter rows', async () => {
    await sql`create database k8_rows`.execute(h.db);
    const url = new URL(h.container.getConnectionUri());
    url.pathname = '/k8_rows';
    const db = createDb(url.toString(), silentLogger, MIGRATE_DB_POOL);
    try {
      const k8Only = {
        module: identityMigrations.module,
        migrations: {
          '2026-12-07-001-device-profiles': identityMigrations.migrations['2026-12-07-001-device-profiles'],
        },
      } as typeof identityMigrations;
      expect(await runMigrations(db, [k8Only], silentLogger)).toHaveLength(1);
      await sql`
        insert into tohe_identity.devices (id, credential_hash, created_at, last_seen_at)
        values (gen_random_uuid(), ${randomBytes(32)}, now(), now())`.execute(db);
      await sql`
        insert into tohe_identity.rate_limits (key, points, expire) values
          ('ip_device:203.0.113.7', 1, null), ('profile_churn:x', 1, null), ('save_push:y', 1, null)`.execute(db);

      const refused = runMigrations(db, [identityMigrations], silentLogger);
      await expect(refused).rejects.toThrow(MigrationError);
      await expect(runMigrations(db, [identityMigrations], silentLogger)).rejects.toThrow(/pnpm stack:reset/);
      expect(K8_ROWS_REFUSAL).toMatch(/pnpm stack:reset/);
      expect(await count(db, 'devices')).toBe(1);

      await sql`delete from tohe_identity.devices`.execute(db);
      const applied = await runMigrations(db, [identityMigrations], silentLogger);
      expect(applied.map((m) => m.migration)).toEqual(['2026-12-13-001-private-identity']);
      expect(await runMigrations(db, [identityMigrations], silentLogger)).toEqual([]);
      const { rows } = await sql<{ key: string }>`select key from tohe_identity.rate_limits order by key`.execute(db);
      expect(rows.map((row) => row.key)).toEqual(['save_push:y']);
    } finally {
      await db.destroy();
    }
  });
});
