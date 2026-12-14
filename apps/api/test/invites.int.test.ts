// Identity spec §10: T-11, T-13 and T-14, entering with an invite (§4.1), against a throwaway PostgreSQL.
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { formatCode, newCode } from '../src/modules/identity/codes.ts';
import { USERNAME_CHECK_POINTS } from '../src/modules/identity/limiter.ts';
import { INVITE_LIFETIME_MS } from '../src/modules/identity/owner.ts';
import {
  count,
  createLinkCode,
  deleteMe,
  devicesOf,
  getMe,
  type Harness,
  MINUTE_MS,
  newNonce,
  newPlayer,
  newUsername,
  pointsOf,
  profileExists,
  redeem,
  redeemLinkCode,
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

const INVALID = { status: 400, body: { error: 'invalid_or_expired' } };

describe('invites.int', () => {
  it('a redemption creates the profile and its device and sets the cookie; a replay with the same nonce within 10 minutes gives the same device row a new credential and adds no row; a wrong nonce, a later replay or a device that moved on fails', async () => {
    const invite = await h.owner.createInvite();
    const body = { code: invite.code, username: newUsername(), profileId: randomUUID(), nonce: newNonce() };
    const devices = await count(h.db, 'devices');

    const first = await redeem(h.app, { ...body, avatar: 'avatar-3' });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ profileId: body.profileId, username: body.username, avatar: 'avatar-3' });
    expect(first.setDevice).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await count(h.db, 'devices')).toBe(devices + 1);
    const [deviceId] = await devicesOf(h.db, body.profileId);
    expect(await getMe(h.app, first.setDevice)).toMatchObject({ status: 200, body: first.body });

    // The answer was lost: the same body again, a few minutes later.
    h.advanceMs(9 * MINUTE_MS);
    const replay = await redeem(h.app, body);
    expect(replay).toMatchObject({ status: 200, body: first.body });
    expect(replay.setDevice).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(replay.setDevice).not.toBe(first.setDevice);
    expect(await count(h.db, 'devices')).toBe(devices + 1);
    expect(await devicesOf(h.db, body.profileId)).toEqual([deviceId]);
    expect((await getMe(h.app, first.setDevice)).status).toBe(404);
    expect((await getMe(h.app, replay.setDevice)).status).toBe(200);

    expect(await redeem(h.app, { ...body, nonce: newNonce() })).toMatchObject(INVALID);
    expect(await redeem(h.app, { ...body, profileId: randomUUID() })).toMatchObject(INVALID);
    h.advanceMs(MINUTE_MS + 1);
    expect(await redeem(h.app, body)).toMatchObject(INVALID);
    expect(await count(h.db, 'devices')).toBe(devices + 1);

    // A device that moved on: it took another profile by a link code, so the replay no longer applies.
    const second = await h.owner.createInvite();
    const movedBody = { code: second.code, username: newUsername(), profileId: randomUUID(), nonce: newNonce() };
    const moved = await redeem(h.app, movedBody);
    expect(moved.status).toBe(201);
    const other = await newPlayer(h);
    const link = (await createLinkCode(h.app, other.cookie)).body as { code: string };
    expect((await redeemLinkCode(h.app, link.code, moved.setDevice)).status).toBe(200);
    expect(await redeem(h.app, movedBody)).toMatchObject(INVALID);
  });

  it('a device that redeems an invite switches to the new profile with a new credential and adds no row', async () => {
    const before = await newPlayer(h);
    const [deviceId] = await devicesOf(h.db, before.profileId);
    const invite = await h.owner.createInvite();
    const devices = await count(h.db, 'devices');
    const switched = await redeem(h.app, { code: invite.code }, { cookie: before.cookie });
    expect(switched.status).toBe(201);
    const { profileId } = switched.body as { profileId: string };
    expect(await count(h.db, 'devices')).toBe(devices);
    expect(await devicesOf(h.db, profileId)).toEqual([deviceId]);
    expect(await devicesOf(h.db, before.profileId)).toEqual([]);
    expect(await profileExists(h.db, before.profileId)).toBe(true);
    expect((await getMe(h.app, before.cookie)).status).toBe(404);
    expect(await getMe(h.app, switched.setDevice)).toMatchObject({ status: 200, body: { profileId } });
  });

  it('a double submit of one redemption: the second is a valid replay; only the newest credential works', async () => {
    for (let round = 0; round < 5; round += 1) {
      const invite = await h.owner.createInvite();
      const body = { code: invite.code, username: newUsername(), profileId: randomUUID(), nonce: newNonce() };
      const devices = await count(h.db, 'devices');
      const [a, b] = await Promise.all([redeem(h.app, body), redeem(h.app, body)]);
      // One created the profile; the other waited for the code's row, found it consumed with this id and nonce, and
      // answered as a replay: the same device row, with a new credential.
      expect([a.status, b.status].sort(), `round ${round}`).toEqual([200, 201]);
      const [created, replayed] = a.status === 201 ? [a, b] : [b, a];
      expect(replayed.body).toEqual(created.body);
      expect(await count(h.db, 'devices')).toBe(devices + 1);
      expect(replayed.setDevice).not.toBe(created.setDevice);
      expect((await getMe(h.app, created.setDevice)).status).toBe(404);
      expect(await getMe(h.app, replayed.setDevice)).toMatchObject({ status: 200, body: created.body });
    }
  });

  it("each profile_id_taken spends a point of the invite's username_check bucket, so a client cannot loop on it", async () => {
    const holder = await newPlayer(h);
    const invite = await h.owner.createInvite();
    for (let i = 0; i < USERNAME_CHECK_POINTS; i += 1) {
      expect((await redeem(h.app, { code: invite.code, profileId: holder.profileId })).status, `try ${i}`).toBe(409);
    }
    expect(await pointsOf(h.db, `username_check:${invite.id}`)).toBe(USERNAME_CHECK_POINTS);
    const stopped = await redeem(h.app, { code: invite.code, profileId: holder.profileId });
    expect(stopped).toMatchObject({ status: 429, body: { error: 'try_later', retryAfter: expect.any(Number) } });
    // The redemption buckets got their points back each time; the code is still live for a fresh id.
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    expect((await redeem(h.app, { code: invite.code })).status).toBe(201);
  });

  it('a redemption with an existing or retired profile id answers 409 profile_id_taken, keeps the code live and re-owns nothing', async () => {
    const holder = await newPlayer(h);
    const [holderDevice] = await devicesOf(h.db, holder.profileId);
    const invite = await h.owner.createInvite();
    const taken = await redeem(h.app, { code: invite.code, profileId: holder.profileId });
    expect(taken).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    expect(taken.setDevice).toBeUndefined();
    const other = await newPlayer(h);
    const fromDevice = await redeem(
      h.app,
      { code: invite.code, profileId: holder.profileId.toUpperCase() },
      { cookie: other.cookie },
    );
    expect(fromDevice).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    expect(await devicesOf(h.db, holder.profileId)).toEqual([holderDevice]);
    expect((await getMe(h.app, other.cookie)).body).toMatchObject({ profileId: other.profileId });
    expect((await getMe(h.app, holder.cookie)).body).toMatchObject({ username: holder.username });

    // Retired: deleted by its player, then redeemed again with that id, with and without a device.
    const gone = await newPlayer(h);
    expect((await deleteMe(h.app, gone.username, gone.cookie)).status).toBe(204);
    for (const cookie of [undefined, other.cookie]) {
      const again = await redeem(h.app, { code: invite.code, profileId: gone.profileId }, { cookie });
      expect(again).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
    }
    expect(await profileExists(h.db, gone.profileId)).toBe(false);

    // Every 409 left the code live, and gave its points back (§6).
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    expect((await redeem(h.app, { code: invite.code })).status).toBe(201);
  });

  it('a delete and a redemption of the same profile id at once: the id ends retired, never re-owned', async () => {
    for (let round = 0; round < 10; round += 1) {
      const player = await newPlayer(h);
      const invite = await h.owner.createInvite();
      const [deleted, redeemed] = await Promise.all([
        deleteMe(h.app, player.username, player.cookie),
        redeem(h.app, { code: invite.code, profileId: player.profileId }),
      ]);
      expect(deleted.status, `round ${round}`).toBe(204);
      expect(redeemed, `round ${round}`).toMatchObject({ status: 409, body: { error: 'profile_id_taken' } });
      expect(await profileExists(h.db, player.profileId)).toBe(false);
      const { rows } = await sql<{ n: string }>`
        select count(*) as n from tohe_identity.retired_ids where value = ${player.profileId}`.execute(h.db);
      expect(Number(rows[0]?.n)).toBe(1);
    }
  });

  it('a code is single use; of two concurrent redeems exactly one wins; expired, revoked and wrong codes answer the same 400', async () => {
    const invite = await h.owner.createInvite();
    expect((await redeem(h.app, { code: invite.code })).status).toBe(201);
    const used = await redeem(h.app, { code: invite.code });
    expect(used).toMatchObject(INVALID);
    expect(used.setDevice).toBeUndefined();

    for (let round = 0; round < 5; round += 1) {
      const raced = await h.owner.createInvite();
      const profiles = await count(h.db, 'profiles');
      const results = await Promise.all([1, 2].map(() => redeem(h.app, { code: raced.code })));
      expect(results.map((r) => r.status).sort(), `round ${round}`).toEqual([201, 400]);
      expect(await count(h.db, 'profiles')).toBe(profiles + 1);
    }

    const expired = await h.owner.createInvite();
    const revoked = await h.owner.createInvite();
    expect(await h.owner.revokeInvite(revoked.id)).toBe(true);
    h.advanceMs(INVITE_LIFETIME_MS - 1);
    // Read leniently: lower case, spaces for dashes, O for 0 and L for 1.
    const lenient = await h.owner.createInvite();
    const typed = lenient.code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l');
    expect((await redeem(h.app, { code: typed })).status).toBe(201);
    h.advanceMs(1);
    const answers = [
      await redeem(h.app, { code: expired.code }),
      await redeem(h.app, { code: revoked.code }),
      await redeem(h.app, { code: formatCode(newCode('invite')) }),
      await redeem(h.app, { code: newCode('invite') }),
    ];
    for (const answer of answers) {
      expect(answer).toMatchObject(INVALID);
      expect(answer.setDevice).toBeUndefined();
    }

    // A malformed code is refused before any point is taken.
    await h.owner.resetLimits();
    for (const code of ['', 'ABCDE', newCode('link'), `${newCode('invite')}A`, 'UUUUU-UUUUU-UUUUU-UUUUU']) {
      expect(await redeem(h.app, { code }), code).toMatchObject({ status: 400, body: { error: 'invalid_request' } });
    }
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    expect(await redeem(h.app, { code: invite.code, nonce: 'short' })).toMatchObject({
      status: 400,
      body: { error: 'invalid_request' },
    });
    expect(await redeem(h.app, { code: invite.code, profileId: 'not-a-uuid' })).toMatchObject({ status: 400 });
    expect(await redeem(h.app, { code: invite.code, avatar: 'avatar-9' })).toMatchObject({ status: 400 });
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
  });
});
