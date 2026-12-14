// Identity spec §10: T-18 and T-65, the rate limits of §6, against a throwaway PostgreSQL.
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newCode } from '../src/modules/identity/codes.ts';
import { REDEEM_DEVICE_POINTS, REDEEM_GLOBAL_POINTS } from '../src/modules/identity/limiter.ts';
import {
  type CallResult,
  checkUsername,
  count,
  createLinkCode,
  devicesOf,
  type Harness,
  newPlayer,
  newUsername,
  pointsOf,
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

const GLOBAL = 'redeem:global';
const INVALID = { status: 400, body: { error: 'invalid_or_expired' } };

function expectTryLater(result: CallResult): void {
  expect(result).toMatchObject({ status: 429, body: { error: 'try_later', retryAfter: expect.any(Number) } });
  expect(Number(result.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(result.setDevice).toBeUndefined();
}

let address = 0;
// A different client address on every call, IPv4 and IPv6 in turn: the API must not care.
function someAddress(): string {
  address += 1;
  return address % 2 === 0 ? `198.18.${address >> 8}.${address & 0xff}` : `2001:db8:${address.toString(16)}::1`;
}

describe('rate-limits.int', () => {
  it('of 50 concurrent wrong redemptions at most 30 reach the code check; then every redemption answers 429 before the code is checked; a live code gives its point back; a device stops at 10 without spending global points; X-Forwarded-For changes nothing', async () => {
    expect(REDEEM_GLOBAL_POINTS).toBe(30);
    expect(REDEEM_DEVICE_POINTS).toBe(10);

    // 50 wrong guesses at once, each from "another address", invites and link codes mixed.
    const guesses = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        i % 2 === 0
          ? redeem(h.app, { code: newCode('invite') }, { forwardedFor: someAddress() })
          : redeemLinkCode(h.app, newCode('link'), undefined, { forwardedFor: someAddress() }),
      ),
    );
    const checked = guesses.filter((r) => r.status === 400);
    const limited = guesses.filter((r) => r.status === 429);
    expect(checked).toHaveLength(REDEEM_GLOBAL_POINTS);
    expect(limited).toHaveLength(50 - REDEEM_GLOBAL_POINTS);
    for (const r of checked) expect(r).toMatchObject(INVALID);
    for (const r of limited) expectTryLater(r);

    // Now every redemption answers 429 before its code is checked, live ones and the owner's included.
    const player = await (async () => {
      await h.owner.resetLimits();
      const p = await newPlayer(h);
      for (let i = 0; i < REDEEM_GLOBAL_POINTS; i += 1) await redeem(h.app, { code: newCode('invite') });
      return p;
    })();
    const [deviceId] = await devicesOf(h.db, player.profileId);
    const invite = await h.owner.createInvite();
    const link = (await createLinkCode(h.app, player.cookie)).body as { code: string };
    const recovery = await h.owner.recover(player.username);
    const devices = await count(h.db, 'devices');
    expectTryLater(await redeem(h.app, { code: invite.code }, { forwardedFor: someAddress() }));
    expectTryLater(await redeemLinkCode(h.app, link.code));
    expectTryLater(await redeemLinkCode(h.app, recovery?.code ?? ''));
    expectTryLater(await checkUsername(h.app, invite.code, newUsername()));
    expect(await count(h.db, 'devices')).toBe(devices);
    // Devices that hold a profile play on.
    expect((await createLinkCode(h.app, player.cookie)).status).toBe(201);

    // The owner's lever: `limits reset`. The codes stayed live.
    await h.owner.resetLimits();
    expect((await redeem(h.app, { code: invite.code })).status).toBe(201);
    expect((await redeemLinkCode(h.app, recovery?.code ?? '')).status).toBe(200);

    // A live code gives its points back; a wrong one keeps them.
    await h.owner.resetLimits();
    for (let i = 0; i < REDEEM_GLOBAL_POINTS - 1; i += 1) {
      expect(await redeem(h.app, { code: newCode('invite') })).toMatchObject(INVALID);
    }
    expect(await pointsOf(h.db, GLOBAL)).toBe(REDEEM_GLOBAL_POINTS - 1);
    const live = await h.owner.createInvite();
    expect((await checkUsername(h.app, live.code, newUsername())).status).toBe(200);
    expect((await redeem(h.app, { code: live.code })).status).toBe(201);
    const fresh = (await createLinkCode(h.app, player.cookie)).body as { code: string };
    expect((await redeemLinkCode(h.app, fresh.code)).status).toBe(200);
    expect(await pointsOf(h.db, GLOBAL)).toBe(REDEEM_GLOBAL_POINTS - 1);
    expect(await redeem(h.app, { code: newCode('invite') })).toMatchObject(INVALID);
    expectTryLater(await redeem(h.app, { code: newCode('invite') }));

    // A device stops at its 10 without spending global points; requests without a cookie still get through.
    await h.owner.resetLimits();
    for (let i = 0; i < REDEEM_DEVICE_POINTS; i += 1) {
      expect(await redeemLinkCode(h.app, newCode('link'), player.cookie)).toMatchObject(INVALID);
    }
    expectTryLater(await redeemLinkCode(h.app, newCode('link'), player.cookie));
    expectTryLater(await redeem(h.app, { code: newCode('invite') }, { cookie: player.cookie }));
    expect(await pointsOf(h.db, GLOBAL)).toBe(REDEEM_DEVICE_POINTS);
    expect(await pointsOf(h.db, `redeem:dev:${deviceId}`)).toBeGreaterThan(REDEEM_DEVICE_POINTS);
    expect(await redeem(h.app, { code: newCode('invite') })).toMatchObject(INVALID);

    // No limiter key holds an address: every key is one of §6's.
    const { rows } = await sql<{ key: string }>`select key from tohe_identity.rate_limits`.execute(h.db);
    const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
    const known = new RegExp(`^(redeem:global|(redeem:dev|username_check|link_issue|save_push):${uuid})$`);
    expect(rows.length).toBeGreaterThan(0);
    for (const { key } of rows) expect(key).toMatch(known);
  });

  it('routes that need the limiter answer 503 when its store is unreachable', async () => {
    const player = await newPlayer(h);
    const invite = await h.owner.createInvite();
    const link = (await createLinkCode(h.app, player.cookie)).body as { code: string };
    const devices = await count(h.db, 'devices');
    await sql`alter table tohe_identity.rate_limits rename to rate_limits_away`.execute(h.db);
    try {
      const unavailable = { status: 503, body: { error: 'unavailable' } };
      expect(await redeem(h.app, { code: invite.code })).toMatchObject(unavailable);
      expect(await redeem(h.app, { code: invite.code }, { cookie: player.cookie })).toMatchObject(unavailable);
      expect(await checkUsername(h.app, invite.code, newUsername())).toMatchObject(unavailable);
      expect(await redeemLinkCode(h.app, link.code)).toMatchObject(unavailable);
      expect(await createLinkCode(h.app, player.cookie)).toMatchObject(unavailable);
      expect(await count(h.db, 'devices')).toBe(devices);
    } finally {
      await sql`alter table tohe_identity.rate_limits_away rename to rate_limits`.execute(h.db);
    }
    // Nothing was spent: both codes are still live.
    expect((await redeem(h.app, { code: invite.code })).status).toBe(201);
    expect((await redeemLinkCode(h.app, link.code)).status).toBe(200);
  });
});
