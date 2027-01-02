// Identity spec §10: T-13, T-14, T-17, T-36, T-37 and T-38 with the fake provider (§4.1, §4.3, §4.4), against a
// throwaway PostgreSQL. The real code grant against the mock provider is sign-in-provider.int.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { formatCode, newCode } from '../src/modules/identity/codes.ts';
import { INVITE_LIFETIME_MS } from '../src/modules/identity/invites.ts';
import { USERNAME_CHECK_POINTS } from '../src/modules/identity/limiter.ts';
import {
  call,
  count,
  deleteMe,
  devicesOf,
  FINISH_PATH,
  getMe,
  type Harness,
  newPlayer,
  newSubject,
  newUsername,
  pointsOf,
  profileExists,
  START_PATH,
  signIn,
  signOut,
  startHarness,
  startSignIn,
} from './support/identity-harness.ts';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});

afterAll(async () => {
  await h?.stop();
});

beforeEach(async () => {
  h.provider.mode = 'ok';
  await h.owner.resetLimits();
});

const INVALID = { status: 400, body: { error: 'invalid_or_expired' } };
const FAILED = { status: 400, body: { error: 'sign_in_failed' } };

describe('sign-in.int', () => {
  it('start answers the provider URL with scope openid only and sets __Host-tohe_signin for 10 minutes', async () => {
    const before = { profiles: await count(h.db, 'profiles'), devices: await count(h.db, 'devices') };
    const started = await call(h.app, 'POST', START_PATH, {});
    expect(started.status).toBe(200);
    const url = new URL((started.body as { url: string }).url);
    expect(url.searchParams.get('scope')).toBe('openid');
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(started.signinCookieLine).toMatch(
      /^__Host-tohe_signin=[A-Za-z0-9_-]+; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
    // Starting writes nothing to the database (§3.4).
    expect({ profiles: await count(h.db, 'profiles'), devices: await count(h.db, 'devices') }).toEqual(before);
  });

  it('a first sign-in with an invite and a free username creates the profile bound to the account and its device, sets the cookie and consumes the code; a second sign-in of that account on another browser gets the same profile without an invite and leaves an invite it carries live', async () => {
    const invite = await h.owner.createInvite();
    const subject = newSubject();
    const username = newUsername();
    const devices = await count(h.db, 'devices');
    const first = await signIn(h.app, subject, { invite: { code: invite.code, username, avatar: 'avatar-3' } });
    expect(first.status).toBe(201);
    const { profileId } = first.body as { profileId: string };
    expect(first.body).toEqual({ profileId, username, avatar: 'avatar-3', created: true });
    expect(first.setDevice).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.setSignin).toBe('');
    expect(await count(h.db, 'devices')).toBe(devices + 1);
    expect(await getMe(h.app, first.setDevice)).toMatchObject({ status: 200, body: { profileId, username } });
    expect(await signIn(h.app, newSubject(), { invite: { code: invite.code } })).toMatchObject(INVALID);

    // Another browser, the same account: the same profile, a second device; an invite it carries stays live.
    const unused = await h.owner.createInvite();
    const second = await signIn(h.app, subject, { invite: { code: unused.code } });
    expect(second).toMatchObject({ status: 200, body: { profileId, username, created: false } });
    expect(second.setDevice).not.toBe(first.setDevice);
    expect(await devicesOf(h.db, profileId)).toHaveLength(2);
    expect((await getMe(h.app, first.setDevice)).status).toBe(200);
    expect((await signIn(h.app, newSubject(), { invite: { code: unused.code } })).status).toBe(201);
  });

  it('an unbound account without an invite answers no_profile and writes nothing', async () => {
    const profiles = await count(h.db, 'profiles');
    const devices = await count(h.db, 'devices');
    const answer = await signIn(h.app, newSubject());
    expect(answer).toMatchObject({ status: 400, body: { error: 'no_profile' } });
    expect(answer.setDevice).toBeUndefined();
    expect(answer.setSignin).toBe('');
    expect(await count(h.db, 'profiles')).toBe(profiles);
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('finish refuses without the sign-in cookie, with another state, with a code from another sign-in or a provider error, and clears the cookie every time', async () => {
    const player = await newPlayer(h);
    // No cookie: the redirect of a sign-in this browser never started.
    const other = await startSignIn(h.app);
    const noCookie = await call(h.app, 'POST', FINISH_PATH, {
      query: `code=${player.subject}&state=${other.state}`,
    });
    expect(noCookie).toMatchObject(FAILED);
    expect(noCookie.setSignin).toBe('');
    // A forged cookie.
    const forged = await call(
      h.app,
      'POST',
      FINISH_PATH,
      { query: `code=${player.subject}&state=x` },
      { signin: 'not-json' },
    );
    expect(forged).toMatchObject(FAILED);
    // Another state: a redirect meant for another browser (login CSRF, TH-43).
    const mixed = await signIn(h.app, player.subject, { query: () => `code=${player.subject}&state=${other.state}` });
    expect(mixed).toMatchObject(FAILED);
    expect(mixed.setDevice).toBeUndefined();
    expect(mixed.setSignin).toBe('');
    // The provider's own refusal.
    const denied = await signIn(h.app, player.subject, { query: (s) => `error=access_denied&state=${s.state}` });
    expect(denied).toMatchObject(FAILED);
    // The nonce and the verifier of the cookie reach the provider's checks.
    const ok = await signIn(h.app, player.subject);
    expect(ok.status).toBe(200);
    expect(h.provider.lastChecks?.nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(h.provider.lastChecks?.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('a malformed body or invite answers invalid_request before the provider is asked and takes no point', async () => {
    const started = await startSignIn(h.app);
    const tooLong = await call(h.app, 'POST', FINISH_PATH, { query: 'x'.repeat(2049) }, { signin: started.signin });
    expect(tooLong).toMatchObject({ status: 400 });
    for (const code of ['', 'ABCDE', `${newCode('invite')}A`, 'UUUUU-UUUUU-UUUUU-UUUUU']) {
      const answer = await signIn(h.app, newSubject(), { invite: { code } });
      expect(answer, code).toMatchObject({ status: 400, body: { error: 'invalid_request' } });
      expect(answer.setSignin, code).toBe('');
    }
    const invite = await h.owner.createInvite();
    expect(await signIn(h.app, newSubject(), { invite: { code: invite.code, username: 'no spaces' } })).toMatchObject({
      status: 400,
      body: { error: 'invalid_request' },
    });
    expect(await signIn(h.app, newSubject(), { invite: { code: invite.code, avatar: 'avatar-9' } })).toMatchObject({
      status: 400,
    });
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
  });

  it('an invite is single use; of two concurrent sign-ins of two accounts with one code exactly one creates a profile; expired, revoked and wrong codes answer the same 400', async () => {
    for (let round = 0; round < 5; round += 1) {
      const raced = await h.owner.createInvite();
      const profiles = await count(h.db, 'profiles');
      const results = await Promise.all(
        [1, 2].map(() => signIn(h.app, newSubject(), { invite: { code: raced.code } })),
      );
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
    expect((await signIn(h.app, newSubject(), { invite: { code: typed } })).status).toBe(201);
    h.advanceMs(1);
    for (const code of [expired.code, revoked.code, formatCode(newCode('invite')), newCode('invite')]) {
      const answer = await signIn(h.app, newSubject(), { invite: { code } });
      expect(answer).toMatchObject(INVALID);
      expect(answer.setDevice).toBeUndefined();
    }
  });

  it('the same account finishing twice at once ends with one profile: with two invites the other stays live; with one invite or one username the second signs in', async () => {
    for (let round = 0; round < 5; round += 1) {
      const subject = newSubject();
      const [a, b] = [await h.owner.createInvite(), await h.owner.createInvite()];
      const profiles = await count(h.db, 'profiles');
      const results = await Promise.all([
        signIn(h.app, subject, { invite: { code: a.code } }),
        signIn(h.app, subject, { invite: { code: b.code } }),
      ]);
      expect(results.map((r) => r.status).sort(), `round ${round}`).toEqual([200, 201]);
      const ids = results.map((r) => (r.body as { profileId: string }).profileId);
      expect(ids[0]).toBe(ids[1]);
      expect(await count(h.db, 'profiles')).toBe(profiles + 1);
      const live = (await h.owner.listInvites()).map((invite) => invite.id);
      expect([a.id, b.id].filter((id) => live.includes(id))).toHaveLength(1);
    }
    // One invite on two devices, and two invites with one username: the loser is step 5 too, not a refusal.
    for (let round = 0; round < 5; round += 1) {
      const subject = newSubject();
      const one = await h.owner.createInvite();
      const same = await Promise.all([1, 2].map(() => signIn(h.app, subject, { invite: { code: one.code } })));
      expect(same.map((r) => r.status).sort(), `one invite, round ${round}`).toEqual([200, 201]);

      const other = newSubject();
      const [a, b] = [await h.owner.createInvite(), await h.owner.createInvite()];
      const username = newUsername();
      const named = await Promise.all([
        signIn(h.app, other, { invite: { code: a.code, username } }),
        signIn(h.app, other, { invite: { code: b.code, username } }),
      ]);
      expect(named.map((r) => r.status).sort(), `one username, round ${round}`).toEqual([200, 201]);
    }
  });

  it("username_taken keeps the code live and spends a point of the invite's username_check bucket, so a client cannot loop on it", async () => {
    const holder = await newPlayer(h);
    const invite = await h.owner.createInvite();
    for (let i = 0; i < USERNAME_CHECK_POINTS; i += 1) {
      const taken = await signIn(h.app, newSubject(), { invite: { code: invite.code, username: holder.username } });
      expect(taken, `try ${i}`).toMatchObject({ status: 409, body: { error: 'username_taken' } });
    }
    const stopped = await signIn(h.app, newSubject(), { invite: { code: invite.code, username: holder.username } });
    expect(stopped).toMatchObject({ status: 429, body: { error: 'try_later', retryAfter: expect.any(Number) } });
    // The redemption buckets got their points back each time; the code is still live for a free name.
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    expect((await signIn(h.app, newSubject(), { invite: { code: invite.code } })).status).toBe(201);
  });

  it('a device holding A that signs in as B holds only B, with a new credential; the old credential answers not_found; A is unchanged; signing in again as B gives yet another credential', async () => {
    const a = await newPlayer(h);
    const b = await newPlayer(h);
    const [deviceId] = await devicesOf(h.db, a.profileId);
    const devices = await count(h.db, 'devices');
    const switched = await signIn(h.app, b.subject, { cookie: a.cookie });
    expect(switched).toMatchObject({ status: 200, body: { profileId: b.profileId, created: false } });
    expect(await count(h.db, 'devices')).toBe(devices);
    expect(await devicesOf(h.db, a.profileId)).toEqual([]);
    expect(await devicesOf(h.db, b.profileId)).toContain(deviceId);
    expect(await profileExists(h.db, a.profileId)).toBe(true);
    expect((await getMe(h.app, a.cookie)).status).toBe(404);
    expect(await getMe(h.app, switched.setDevice)).toMatchObject({ status: 200, body: { profileId: b.profileId } });

    const again = await signIn(h.app, b.subject, { cookie: switched.setDevice });
    expect(again.status).toBe(200);
    expect(again.setDevice).not.toBe(switched.setDevice);
    expect((await getMe(h.app, switched.setDevice)).status).toBe(404);
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it("signOut deletes only this device, clears the cookie, and the credential then answers not_found; the profile's other devices keep it", async () => {
    const player = await newPlayer(h);
    const laptop = await signIn(h.app, player.subject);
    expect(await devicesOf(h.db, player.profileId)).toHaveLength(2);
    const out = await signOut(h.app, player.cookie);
    expect(out.status).toBe(204);
    expect(out.setDevice).toBe('');
    expect(out.setCookieLine).toMatch(/Max-Age=0/);
    expect((await getMe(h.app, player.cookie)).status).toBe(404);
    expect(await devicesOf(h.db, player.profileId)).toHaveLength(1);
    expect(await getMe(h.app, laptop.setDevice)).toMatchObject({ status: 200, body: { profileId: player.profileId } });
    // Without a device: 204, the cookie cleared all the same.
    expect(await signOut(h.app, undefined)).toMatchObject({ status: 204, setDevice: '' });
    // The account signs in again.
    expect((await signIn(h.app, player.subject)).status).toBe(200);
  });

  it('a deleted profile frees its account: the account needs a new invite, and gets a new profile id', async () => {
    const player = await newPlayer(h);
    expect((await deleteMe(h.app, player.username, player.cookie)).status).toBe(204);
    expect(await signIn(h.app, player.subject)).toMatchObject({ status: 400, body: { error: 'no_profile' } });
    const invite = await h.owner.createInvite();
    const back = await signIn(h.app, player.subject, { invite: { code: invite.code, username: player.username } });
    expect(back.status).toBe(201);
    expect((back.body as { profileId: string }).profileId).not.toBe(player.profileId);
  });

  it('an unreachable provider answers 503 to start and finish, and the next sign-in works once it is back', async () => {
    const player = await newPlayer(h);
    const started = await startSignIn(h.app);
    h.provider.mode = 'unavailable';
    expect(await call(h.app, 'POST', START_PATH, {})).toMatchObject({ status: 503, body: { error: 'unavailable' } });
    const finish = await call(
      h.app,
      'POST',
      FINISH_PATH,
      { query: `code=${player.subject}&state=${started.state}` },
      { signin: started.signin },
    );
    expect(finish).toMatchObject({ status: 503, body: { error: 'unavailable' } });
    expect(finish.setSignin).toBe('');
    h.provider.mode = 'ok';
    expect((await signIn(h.app, player.subject)).status).toBe(200);
  });
});
