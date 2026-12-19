// Identity spec §10: T-15, usernames (§2.2) and checkUsername (§4.1 step 2), against a throwaway PostgreSQL.
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newCode } from '../src/modules/identity/codes.ts';
import { USERNAME_CHECK_POINTS } from '../src/modules/identity/limiter.ts';
import {
  checkUsername,
  count,
  type Harness,
  newUsername,
  pointsOf,
  signUp,
  startHarness,
} from './support/identity-harness.ts';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});

afterAll(async () => {
  await h?.stop();
});

beforeEach(async () => {
  await h.owner.resetLimits();
});

async function stored(profileId: string): Promise<string | undefined> {
  const { rows } = await sql<{ username: string }>`
    select username from tohe_identity.profiles where id = ${profileId}`.execute(h.db);
  return rows[0]?.username;
}

describe('usernames.int', () => {
  it('refuses usernames outside the pattern and non-ASCII look-alikes, stores lower case, keeps one owner under concurrent sign-ins; checkUsername needs a live invite and stops at its bucket', async () => {
    const invite = await h.owner.createInvite();
    const profiles = await count(h.db, 'profiles');
    const refused = ['ab', 'a'.repeat(21), 'mai anh', 'mai-anh', 'tên', 'playKer', 'İvan', 'ｍａｉ', ''];
    for (const username of refused) {
      expect(await signUp(h.app, { code: invite.code, username }), username).toMatchObject({
        status: 400,
        body: { error: 'invalid_request' },
      });
    }
    expect(await count(h.db, 'profiles')).toBe(profiles);

    const base = newUsername();
    const mixed = await signUp(h.app, { code: invite.code, username: `  ${base.toUpperCase()}.X_1 ` });
    expect(mixed.status).toBe(201);
    const { profileId, username } = mixed.body as { profileId: string; username: string };
    expect(username).toBe(`${base}.x_1`);
    expect(await stored(profileId)).toBe(`${base}.x_1`);

    // Taken in another case: 409, and the code stays live.
    const second = await h.owner.createInvite();
    const clash = await signUp(h.app, { code: second.code, username: `${base}.X_1` });
    expect(clash).toMatchObject({ status: 409, body: { error: 'username_taken' } });
    expect(clash.setDevice).toBeUndefined();
    expect((await signUp(h.app, { code: second.code })).status).toBe(201);

    // Concurrent redeems of one username on different invites: one owner.
    for (let round = 0; round < 5; round += 1) {
      const wanted = newUsername();
      const invites = await Promise.all([1, 2, 3].map(() => h.owner.createInvite()));
      const results = await Promise.all(invites.map((i) => signUp(h.app, { code: i.code, username: wanted })));
      expect(results.map((r) => r.status).sort(), `round ${round}`).toEqual([201, 409, 409]);
      const { rows } = await sql<{ n: string }>`
        select count(*) as n from tohe_identity.profiles where username = ${wanted}`.execute(h.db);
      expect(Number(rows[0]?.n)).toBe(1);
    }

    // checkUsername: needs a live invite; a dead one answers like a failed redemption and keeps its point.
    const live = await h.owner.createInvite();
    expect(await checkUsername(h.app, live.code, `${base}.X_1`)).toMatchObject({
      status: 200,
      body: { available: false },
    });
    expect(await checkUsername(h.app, live.code, newUsername())).toMatchObject({
      status: 200,
      body: { available: true },
    });
    expect(await checkUsername(h.app, live.code, 'no')).toMatchObject({
      status: 400,
      body: { error: 'invalid_request' },
    });
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    for (const code of [invite.code, newCode('invite')]) {
      expect(await checkUsername(h.app, code, newUsername())).toMatchObject({
        status: 400,
        body: { error: 'invalid_or_expired' },
      });
    }
    expect(await pointsOf(h.db, 'redeem:global')).toBe(2);
    // It reserves nothing: the checked name is still free to redeem.
    const checkedName = newUsername();
    expect((await checkUsername(h.app, live.code, checkedName)).body).toEqual({ available: true });

    // The invite's own bucket: USERNAME_CHECK_POINTS checks and username_taken answers per 10 minutes.
    const used = await pointsOf(h.db, `username_check:${live.id}`);
    expect(used).toBe(3);
    for (let i = used; i < USERNAME_CHECK_POINTS; i += 1) {
      expect((await checkUsername(h.app, live.code, newUsername())).status).toBe(200);
    }
    const stopped = await checkUsername(h.app, live.code, newUsername());
    expect(stopped).toMatchObject({ status: 429, body: { error: 'try_later', retryAfter: expect.any(Number) } });
    expect(Number(stopped.headers.get('retry-after'))).toBeGreaterThan(0);
    // A username_taken on the same invite is limited too, and says nothing.
    expect(await signUp(h.app, { code: live.code, username: `${base}.x_1` })).toMatchObject({ status: 429 });
    // Another invite is not affected, and the stopped invite still redeems a free name.
    const fresh = await h.owner.createInvite();
    expect((await checkUsername(h.app, fresh.code, newUsername())).status).toBe(200);
    expect((await signUp(h.app, { code: live.code, username: checkedName })).status).toBe(201);
  });
});
