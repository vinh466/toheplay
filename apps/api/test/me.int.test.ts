// Identity spec §10: T-34, getMe and deleteMe (§4.2, §4.5), against a throwaway PostgreSQL.
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEVICE_COOKIE_NAME,
  deleteMe,
  devicesOf,
  getMe,
  type Harness,
  newPlayer,
  profileExists,
  signIn,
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

describe('me.int', () => {
  it("getMe answers the device's profile; deleteMe needs the username, retires the id, frees the username and the account, deletes the devices, emits identity.profile_deleted and clears the cookie", async () => {
    await h.outbox.dispatchOnce();
    h.deleted.length = 0;
    const player = await newPlayer(h);
    const me = await getMe(h.app, player.cookie);
    expect(me).toMatchObject({ status: 200, body: { profileId: player.profileId, username: player.username } });
    expect((me.body as { avatar: string }).avatar).toMatch(/^avatar-[1-8]$/);
    expect(Object.keys(me.body as object).sort()).toEqual(['avatar', 'canInvite', 'profileId', 'username']);
    const second = (await signIn(h.app, player.subject)).setDevice;
    expect(await devicesOf(h.db, player.profileId)).toHaveLength(2);

    // The username must match, so a stray tap deletes nothing.
    const other = await newPlayer(h);
    for (const username of [other.username, 'nobody_here']) {
      expect(await deleteMe(h.app, username, player.cookie)).toMatchObject({
        status: 400,
        body: { error: 'username_mismatch' },
      });
    }
    expect(await deleteMe(h.app, 'no', player.cookie)).toMatchObject({
      status: 400,
      body: { error: 'invalid_request' },
    });
    expect(await deleteMe(h.app, player.username, undefined)).toMatchObject({
      status: 404,
      body: { error: 'not_found' },
    });
    expect(await profileExists(h.db, player.profileId)).toBe(true);

    // Typed in another case, it is the same username.
    const deleted = await deleteMe(h.app, ` ${player.username.toUpperCase()} `, player.cookie);
    expect(deleted.status).toBe(204);
    expect(deleted.setDevice).toBe('');
    expect(deleted.setCookieLine?.split(';').map((part) => part.trim())).toEqual(
      expect.arrayContaining([`${DEVICE_COOKIE_NAME}=`, 'Max-Age=0', 'Path=/', 'Secure', 'HttpOnly', 'SameSite=Lax']),
    );
    expect(await profileExists(h.db, player.profileId)).toBe(false);
    expect(await devicesOf(h.db, player.profileId)).toEqual([]);
    for (const cookie of [player.cookie, second]) {
      expect(await getMe(h.app, cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    }
    // The account is free again: it needs a new invite.
    expect(await signIn(h.app, player.subject)).toMatchObject({ status: 400, body: { error: 'no_profile' } });
    const { rows } = await sql<{ n: string }>`
      select count(*) as n from tohe_identity.retired_ids where kind = 'profile_id' and value = ${player.profileId}`.execute(
      h.db,
    );
    expect(Number(rows[0]?.n)).toBe(1);
    await h.outbox.dispatchOnce();
    expect(h.deleted).toEqual([player.profileId]);
    expect(await getMe(h.app, other.cookie)).toMatchObject({ status: 200, body: { profileId: other.profileId } });

    // The username is free again, for a new profile id.
    const invite = await h.owner.createInvite();
    const again = await signUp(h.app, { code: invite.code, username: player.username });
    expect(again).toMatchObject({ status: 201, body: { username: player.username } });
    expect((again.body as { profileId: string }).profileId).not.toBe(player.profileId);
  });
});
