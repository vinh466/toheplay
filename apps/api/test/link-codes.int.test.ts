// Identity spec §10: T-16 and T-17, link codes (§4.3) and switching the profile of a device (§4.4), against a
// throwaway PostgreSQL.
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LINK_CODE_LIFETIME_MS } from '../src/modules/identity/link-codes.ts';
import {
  count,
  createLinkCode,
  DAY_MS,
  deleteMe,
  devicesOf,
  getMe,
  type Harness,
  MINUTE_MS,
  newPlayer,
  profileExists,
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

async function linkCode(cookie: string): Promise<{ code: string; expiresAt: string }> {
  const created = await createLinkCode(h.app, cookie);
  expect(created.status).toBe(201);
  return created.body as { code: string; expiresAt: string };
}

describe('link-codes.int', () => {
  it('a device code lives 10 minutes and an owner code 7 days; a new code replaces the live one; redeeming puts the profile on the device and leaves the issuer holding it; single use under concurrency', async () => {
    const issuer = await newPlayer(h);
    const me = { profileId: issuer.profileId, username: issuer.username };
    const first = await linkCode(issuer.cookie);
    expect(first.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(new Date(first.expiresAt).getTime()).toBe(h.now().getTime() + LINK_CODE_LIFETIME_MS.device);
    expect(LINK_CODE_LIFETIME_MS.device).toBe(10 * MINUTE_MS);

    // A new code replaces the live one.
    const second = await linkCode(issuer.cookie);
    expect(await redeemLinkCode(h.app, first.code)).toMatchObject(INVALID);
    const devices = await count(h.db, 'devices');
    const linked = await redeemLinkCode(h.app, second.code.toLowerCase());
    expect(linked).toMatchObject({ status: 200, body: me });
    expect(linked.setDevice).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await count(h.db, 'devices')).toBe(devices + 1);
    expect(await devicesOf(h.db, issuer.profileId)).toHaveLength(2);
    expect(await getMe(h.app, linked.setDevice)).toMatchObject({ status: 200, body: me });
    expect(await getMe(h.app, issuer.cookie)).toMatchObject({ status: 200, body: me });
    // Single use.
    expect(await redeemLinkCode(h.app, second.code)).toMatchObject(INVALID);

    // 10 minutes.
    const expiring = await linkCode(issuer.cookie);
    h.advanceMs(LINK_CODE_LIFETIME_MS.device);
    expect(await redeemLinkCode(h.app, expiring.code)).toMatchObject(INVALID);

    // The owner's code: 7 days, and a new one replaces the live one of the owner, not the device's.
    const deviceCode = await linkCode(issuer.cookie);
    const replaced = await h.owner.recover(issuer.username);
    const recovery = await h.owner.recover(issuer.username);
    expect(recovery?.expiresAt.getTime()).toBe(h.now().getTime() + 7 * DAY_MS);
    expect(await redeemLinkCode(h.app, replaced?.code ?? '')).toMatchObject(INVALID);
    expect((await redeemLinkCode(h.app, deviceCode.code)).status).toBe(200);
    h.advanceMs(7 * DAY_MS - 1);
    expect(await redeemLinkCode(h.app, recovery?.code ?? '')).toMatchObject({ status: 200, body: me });
    const late = await h.owner.recover(issuer.username);
    h.advanceMs(7 * DAY_MS);
    expect(await redeemLinkCode(h.app, late?.code ?? '')).toMatchObject(INVALID);

    // Single use under concurrency.
    for (let round = 0; round < 5; round += 1) {
      const raced = await linkCode(issuer.cookie);
      const before = (await devicesOf(h.db, issuer.profileId)).length;
      const results = await Promise.all([1, 2, 3, 4].map(() => redeemLinkCode(h.app, raced.code)));
      expect(results.map((r) => r.status).sort(), `round ${round}`).toEqual([200, 400, 400, 400]);
      expect(await devicesOf(h.db, issuer.profileId)).toHaveLength(before + 1);
    }

    // Only a device with a profile issues a code.
    expect(await createLinkCode(h.app, undefined)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    // A malformed code is refused before any point is taken.
    await h.owner.resetLimits();
    expect(await redeemLinkCode(h.app, 'ABCDE')).toMatchObject({ status: 400, body: { error: 'invalid_request' } });
  });

  it('a device holding A that redeems B holds only B, with a new credential; the old credential answers not_found; A is unchanged', async () => {
    const a = await newPlayer(h);
    const b = await newPlayer(h);
    const [deviceOfA] = await devicesOf(h.db, a.profileId);
    const devices = await count(h.db, 'devices');

    const code = await linkCode(b.cookie);
    const switched = await redeemLinkCode(h.app, code.code, a.cookie);
    expect(switched).toMatchObject({ status: 200, body: { profileId: b.profileId, username: b.username } });
    expect(switched.setDevice).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(switched.setDevice).not.toBe(a.cookie);
    // The same device row, now holding only B.
    expect(await count(h.db, 'devices')).toBe(devices);
    expect(await devicesOf(h.db, b.profileId)).toContain(deviceOfA);
    expect(await devicesOf(h.db, a.profileId)).toEqual([]);
    expect(await getMe(h.app, a.cookie)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect(await getMe(h.app, switched.setDevice)).toMatchObject({ status: 200, body: { profileId: b.profileId } });
    // A's row is untouched; it follows its retention.
    expect(await profileExists(h.db, a.profileId)).toBe(true);
    const recovered = await h.owner.recover(a.username);
    expect(recovered?.profileId).toBe(a.profileId);

    // Also when the device already holds the profile: a new credential all the same.
    const again = await linkCode(b.cookie);
    const renewed = await redeemLinkCode(h.app, again.code, switched.setDevice);
    expect(renewed.status).toBe(200);
    expect(renewed.setDevice).not.toBe(switched.setDevice);
    expect((await getMe(h.app, switched.setDevice)).status).toBe(404);
    expect((await getMe(h.app, renewed.setDevice)).status).toBe(200);
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('a signout racing a device issuing a link code leaves no live link code of the profile', async () => {
    for (let round = 0; round < 20; round += 1) {
      const player = await newPlayer(h);
      const [signedOut, issued] = await Promise.all([
        h.owner.signout(player.username),
        createLinkCode(h.app, player.cookie),
      ]);
      expect(signedOut?.devices, `round ${round}`).toBe(1);
      expect([201, 404], `round ${round}`).toContain(issued.status);
      expect(await liveLinkCodes(player.profileId), `round ${round}`).toBe(0);
      if (issued.status === 201) {
        expect(await redeemLinkCode(h.app, (issued.body as { code: string }).code)).toMatchObject(INVALID);
      }
      await h.owner.resetLimits();
    }
  });

  it('two devices of one profile issuing a link code at once leave exactly one live device code', async () => {
    for (let round = 0; round < 10; round += 1) {
      const player = await newPlayer(h);
      const second = (await redeemLinkCode(h.app, (await linkCode(player.cookie)).code)).setDevice;
      const issued = await Promise.all([createLinkCode(h.app, player.cookie), createLinkCode(h.app, second)]);
      expect(
        issued.map((r) => r.status),
        `round ${round}`,
      ).toEqual([201, 201]);
      expect(await liveLinkCodes(player.profileId), `round ${round}`).toBe(1);
      const redeemed = await Promise.all(issued.map((r) => redeemLinkCode(h.app, (r.body as { code: string }).code)));
      expect(redeemed.map((r) => r.status).sort(), `round ${round}`).toEqual([200, 400]);
      await h.owner.resetLimits();
    }
  });

  it("a delete or a signout racing a redemption of the profile's link code never deadlocks and leaves no device on the profile", async () => {
    const other = await newPlayer(h);
    for (let round = 0; round < 20; round += 1) {
      const player = await newPlayer(h);
      const code = (await linkCode(player.cookie)).code;
      // From no device, or from a device holding another profile, so the redemption also switches a device.
      const switcher = round % 4 < 2 ? undefined : (await newPlayer(h)).cookie;
      const signout = round % 2 === 1;
      const [ended, redeemed] = await Promise.all([
        signout
          ? h.owner.signout(player.username).then(() => 204)
          : deleteMe(h.app, player.username, player.cookie).then((r) => r.status),
        redeemLinkCode(h.app, code, switcher),
      ]);
      expect(ended, `round ${round}`).toBe(204);
      expect([200, 400], `round ${round}`).toContain(redeemed.status);
      expect(await devicesOf(h.db, player.profileId), `round ${round}`).toEqual([]);
      expect(await liveLinkCodes(player.profileId), `round ${round}`).toBe(0);
      await h.owner.resetLimits();
    }
    expect((await getMe(h.app, other.cookie)).status).toBe(200);
  });
});

async function liveLinkCodes(profileId: string): Promise<number> {
  const { rows } = await sql<{ n: string }>`
    select count(*) as n from tohe_identity.link_codes
    where profile_id = ${profileId} and consumed_at is null and expires_at > ${h.now()}`.execute(h.db);
  return Number(rows[0]?.n);
}
