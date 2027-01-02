// Identity spec §10: T-03, T-04, T-06 and T-12, plus K8's checks that still apply (the body limit, Cache-Control), the
// K8b migration's refusal over K8 rows and the M1 migration's refusal over profiles (§3.6), against a throwaway
// PostgreSQL.
import { randomBytes } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { identityMigrations } from '../src/modules/identity/index.ts';
import { K8_ROWS_REFUSAL } from '../src/modules/identity/migrations/2026-12-13-001-private-identity.ts';
import { PROFILES_REFUSAL } from '../src/modules/identity/migrations/2026-12-19-001-sign-in.ts';
import { RETENTION_DAYS } from '../src/modules/identity/profiles.ts';
import { createDb, MIGRATE_DB_POOL } from '../src/platform/db.ts';
import { MigrationError, runMigrations } from '../src/platform/migrations.ts';
import {
  type CallOptions,
  type CallResult,
  call,
  count,
  DEVICE_COOKIE_NAME,
  devicesOf,
  FINISH_PATH,
  getMe,
  type Harness,
  ME_PATH,
  newPlayer,
  newSubject,
  newUsername,
  profileExists,
  SIGN_OUT_PATH,
  START_PATH,
  signIn,
  startHarness,
  startSignIn,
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
    const created = await signIn(h.app, newSubject(), { invite: { code: invite.code } });
    expect(created.status).toBe(201);
    const attributes = (created.setCookieLine ?? '').split(';').map((part) => part.trim());
    expect(attributes[0]?.startsWith(`${DEVICE_COOKIE_NAME}=`)).toBe(true);
    expect(attributes).toEqual(
      expect.arrayContaining(['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${NINETY_DAYS_SECONDS}`]),
    );
    expect(attributes.some((a) => a.toLowerCase().startsWith('domain'))).toBe(false);

    const next = await h.owner.createInvite();
    const devices = await count(h.db, 'devices');
    // One sign-in, started as a same-origin POST; every refused finish carries its cookie, the provider's redirect and
    // the invite, so a refusal that ran anything would spend the code.
    const subject = newSubject();
    const started = await startSignIn(h.app);
    const finishBody = {
      query: `code=${subject}&state=${started.state}`,
      invite: { code: next.code, username: newUsername() },
    };
    const finish = (options: CallOptions) =>
      call(h.app, 'POST', FINISH_PATH, finishBody, { signin: started.signin, ...options });
    const refusals: CallResult[] = [
      await finish({ contentType: null }),
      await finish({ contentType: 'text/plain' }),
      await finish({ contentType: 'application/x-www-form-urlencoded' }),
      await finish({ origin: null }),
      await finish({ origin: 'https://evil.example' }),
      await finish({ origin: 'https://game-hello.toheplay.localhost:8443' }),
      await finish({ origin: `${PLAYERS_ORIGIN}/` }),
      await finish({ origin: 'null' }),
      await finish({ secFetchSite: 'cross-site' }),
      await finish({ secFetchSite: 'same-site' }),
      await finish({ secFetchSite: 'none' }),
      await call(h.app, 'POST', START_PATH, {}, { origin: 'https://evil.example' }),
      await call(h.app, 'POST', START_PATH, {}, { secFetchSite: 'cross-site' }),
      await call(h.app, 'POST', SIGN_OUT_PATH, {}, { cookie: created.setDevice, origin: 'https://evil.example' }),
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
    ];
    for (const refusal of refusals) {
      expect(refusal).toMatchObject({ status: 403, body: { error: 'forbidden' } });
      expect(refusal.setDevice).toBeUndefined();
    }
    expect(await count(h.db, 'devices')).toBe(devices);

    // The code stayed live through every refusal, and the account is still unbound.
    const sameOrigin = await finish({ secFetchSite: 'same-origin', contentType: 'application/json; charset=utf-8' });
    expect(sameOrigin.status).toBe(201);

    // No CORS preflight is answered.
    const preflight = await call(h.app, 'OPTIONS', FINISH_PATH, undefined, {});
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    expect(preflight.status).toBe(404);
  });

  it('answers 413 to a body over the limit before parsing it', async () => {
    const invite = await h.owner.createInvite();
    const devices = await count(h.db, 'devices');
    const big = JSON.stringify({ query: '', invite: { code: invite.code }, pad: 'x'.repeat(17 * 1024) });
    expect(await call(h.app, 'POST', FINISH_PATH, big)).toMatchObject({ status: 413, body: { error: 'too_large' } });
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('answers with Cache-Control: no-store', async () => {
    const player = await newPlayer(h);
    expect((await getMe(h.app, player.cookie)).headers.get('cache-control')).toBe('no-store');
    expect((await getMe(h.app, undefined)).headers.get('cache-control')).toBe('no-store');
    expect((await call(h.app, 'GET', `${ME_PATH}x`)).headers.get('cache-control')).toBe('no-store');
  });

  it('retention deletes invite codes 30 days after they ended, and nothing earlier', async () => {
    const consumed = await h.owner.createInvite();
    expect((await signIn(h.app, newSubject(), { invite: { code: consumed.code } })).status).toBe(201);
    const revoked = await h.owner.createInvite();
    await h.owner.revokeInvite(revoked.id);
    const live = await h.owner.createInvite();

    const before = await count(h.db, 'invite_codes');
    h.advance(1);
    // A day on: every invite is kept.
    expect((await h.app.identity.runRetention()).codes).toBe(0);
    expect(await count(h.db, 'invite_codes')).toBe(before);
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
    const second = await signIn(h.app, kept.subject);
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

    // The account comes back to nothing: it needs a new invite, and gets a new profile id.
    expect(await signIn(h.app, unused.subject, { cookie: unused.cookie })).toMatchObject({
      status: 400,
      body: { error: 'no_profile' },
    });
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
      expect(applied.map((m) => m.migration)).toEqual([
        '2026-12-13-001-private-identity',
        '2026-12-19-001-sign-in',
        '2027-01-02-001-can-invite',
        '2027-01-02-002-invite-uses',
      ]);
      expect(await runMigrations(db, [identityMigrations], silentLogger)).toEqual([]);
      const { rows } = await sql<{ key: string }>`select key from tohe_identity.rate_limits order by key`.execute(db);
      expect(rows.map((row) => row.key)).toEqual(['save_push:y']);
    } finally {
      await db.destroy();
    }
  });
});

describe('identity migration 2026-12-19-001-sign-in', () => {
  it('refuses to run over profiles, then applies once they are gone: link codes and the replay columns are dropped', async () => {
    await sql`create database k8b_rows`.execute(h.db);
    const url = new URL(h.container.getConnectionUri());
    url.pathname = '/k8b_rows';
    const db = createDb(url.toString(), silentLogger, MIGRATE_DB_POOL);
    try {
      const {
        '2026-12-19-001-sign-in': _,
        '2027-01-02-001-can-invite': _later,
        '2027-01-02-002-invite-uses': _latest,
        ...k8b
      } = identityMigrations.migrations;
      expect(await runMigrations(db, [{ ...identityMigrations, migrations: k8b }], silentLogger)).toHaveLength(2);
      await sql`
        insert into tohe_identity.profiles (id, username, avatar, created_at, last_used_at)
        values (gen_random_uuid(), 'mai', 'avatar-1', now(), now())`.execute(db);
      await sql`
        insert into tohe_identity.rate_limits (key, points, expire) values
          ('link_issue:x', 1, null), ('save_push:y', 1, null)`.execute(db);

      await expect(runMigrations(db, [identityMigrations], silentLogger)).rejects.toThrow(MigrationError);
      await expect(runMigrations(db, [identityMigrations], silentLogger)).rejects.toThrow(/pnpm stack:reset/);
      expect(PROFILES_REFUSAL).toMatch(/pnpm stack:reset/);
      expect(await count(db, 'profiles')).toBe(1);

      await sql`delete from tohe_identity.profiles`.execute(db);
      const applied = await runMigrations(db, [identityMigrations], silentLogger);
      expect(applied.map((m) => m.migration)).toEqual([
        '2026-12-19-001-sign-in',
        '2027-01-02-001-can-invite',
        '2027-01-02-002-invite-uses',
      ]);
      const { rows: tables } = await sql<{ name: string | null }>`
        select to_regclass('tohe_identity.link_codes')::text as name`.execute(db);
      expect(tables[0]?.name).toBeNull();
      const { rows: columns } = await sql<{ column_name: string }>`
        select column_name from information_schema.columns
        where table_schema = 'tohe_identity' and table_name = 'invite_codes'
          and column_name in ('redeem_nonce_hash', 'consumed_device_id')`.execute(db);
      expect(columns).toEqual([]);
      const { rows } = await sql<{ key: string }>`select key from tohe_identity.rate_limits order by key`.execute(db);
      expect(rows.map((row) => row.key)).toEqual(['save_push:y']);
    } finally {
      await db.destroy();
    }
  });
});
