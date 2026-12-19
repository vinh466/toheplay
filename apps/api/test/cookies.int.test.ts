// Identity spec §10: T-19, the API reads only `__Host-` cookies (§5.2; ADR-0008 §6, condition 2). The other half of
// T-19, that no code outside platform/http.ts reads or sets a cookie (packet K8b, B6), is test/cookie-guard.test.ts,
// which needs no Docker.
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  count,
  DEVICE_COOKIE_NAME,
  devicesOf,
  getMe,
  type Harness,
  newPlayer,
  newSubject,
  SIGN_OUT_PATH,
  signIn,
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

describe('cookies.int', () => {
  it('a valid credential in a cookie without the __Host- prefix is ignored', async () => {
    const player = await newPlayer(h);
    const forged = randomBytes(32).toString('base64url');
    const me = { status: 200, body: { profileId: player.profileId } };
    const none = { status: 404, body: { error: 'not_found' } };

    // What a game's origin under the players' domain could set: plain and __Secure- cookies of the same name.
    for (const cookieHeader of [
      `tohe_dev=${player.cookie}`,
      `__Secure-tohe_dev=${player.cookie}`,
      `__host-tohe_dev=${player.cookie}`,
      `${DEVICE_COOKIE_NAME}=${forged}; tohe_dev=${player.cookie}`,
    ]) {
      expect(await getMe(h.app, undefined, { cookieHeader }), cookieHeader).toMatchObject(none);
      // A sign-out with it signs nothing out.
      expect((await call(h.app, 'POST', SIGN_OUT_PATH, {}, { cookieHeader })).status, cookieHeader).toBe(204);
      expect(await getMe(h.app, player.cookie), cookieHeader).toMatchObject(me);
    }
    expect(
      await getMe(h.app, undefined, { cookieHeader: `tohe_dev=${forged}; ${DEVICE_COOKIE_NAME}=${player.cookie}` }),
    ).toMatchObject(me);

    // A sign-in with an invite and only a plain cookie does not switch that device: it makes a new one.
    const [deviceId] = await devicesOf(h.db, player.profileId);
    const devices = await count(h.db, 'devices');
    const invite = await h.owner.createInvite();
    const redeemed = await signIn(h.app, newSubject(), {
      invite: { code: invite.code },
      cookieHeader: `tohe_dev=${player.cookie}`,
    });
    expect(redeemed.status).toBe(201);
    expect(await count(h.db, 'devices')).toBe(devices + 1);
    expect(await devicesOf(h.db, player.profileId)).toEqual([deviceId]);
    expect(await getMe(h.app, player.cookie)).toMatchObject(me);
  });
});
