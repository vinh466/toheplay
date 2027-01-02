// Making an invite in the hub (identity spec §4.7; ADR-0022), against a throwaway PostgreSQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INVITE_CREATE_POINTS } from '../src/modules/identity/limiter.ts';
import {
  call,
  count,
  getMe,
  type Harness,
  INVITES_PATH,
  newPlayer,
  newSubject,
  newUsername,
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

const invite = (cookie: string | undefined, body: object = {}) => call(h.app, 'POST', INVITES_PATH, body, { cookie });

describe('invites.int', () => {
  it('only a player the owner let invite makes one, and it lets one new person in', async () => {
    const player = await newPlayer(h);
    const before = await count(h.db, 'invite_codes');
    expect(await invite(undefined)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect(await getMe(h.app, player.cookie)).toMatchObject({ body: { canInvite: false } });
    expect(await invite(player.cookie)).toMatchObject({ status: 403, body: { error: 'not_allowed' } });
    expect(await count(h.db, 'invite_codes')).toBe(before);

    expect(await h.owner.setCanInvite(player.username.toUpperCase(), true)).toBe(true);
    expect(await getMe(h.app, player.cookie)).toMatchObject({ body: { canInvite: true } });
    const made = await invite(player.cookie);
    expect(made.status).toBe(201);
    const { code } = made.body as { code: string };
    expect((await h.owner.listInvites()).at(-1)).toMatchObject({ label: `hub: ${player.username}` });

    const friend = await signIn(h.app, newSubject(), { invite: { code, username: newUsername() } });
    expect(friend).toMatchObject({ status: 201, body: { created: true } });
    // Who came in by it may not invite in turn.
    expect(await invite(friend.setDevice)).toMatchObject({ status: 403 });
    const second = await signIn(h.app, newSubject(), { invite: { code, username: newUsername() } });
    expect(second).toMatchObject({ status: 400, body: { error: 'invalid_or_expired' } });

    expect(await h.owner.setCanInvite(player.username, false)).toBe(true);
    expect(await invite(player.cookie)).toMatchObject({ status: 403 });
    expect(await h.owner.setCanInvite('nobody_here', true)).toBe(false);
  });

  it('lets in as many new people as it was made for, and never one more, also when they come at once', async () => {
    const player = await newPlayer(h);
    await h.owner.setCanInvite(player.username, true);
    for (const uses of [0, 21, 2.5, 'many', null])
      expect(await invite(player.cookie, { uses }), String(uses)).toMatchObject({
        status: 400,
        body: { error: 'invalid_request' },
      });
    const made = await invite(player.cookie, { uses: 3 });
    expect(made).toMatchObject({ status: 201, body: { uses: 3 } });
    const { code } = made.body as { code: string };
    const join = (username = newUsername()) => signIn(h.app, newSubject(), { invite: { code, username } });
    const mine = async () => (await h.owner.listInvites()).find(({ label }) => label === `hub: ${player.username}`);

    expect((await join()).status).toBe(201);
    expect(await mine()).toMatchObject({ uses: 1, maxUses: 3 });
    // A name that is taken uses nothing up, nor does someone who has an account.
    expect((await join(player.username)).status).toBe(409);
    expect((await signIn(h.app, player.subject, { invite: { code, username: newUsername() } })).status).toBe(200);
    expect(await mine()).toMatchObject({ uses: 1, maxUses: 3 });

    const profiles = await count(h.db, 'profiles');
    const rush = await Promise.all([1, 2, 3, 4].map(() => join()));
    expect(rush.map(({ status }) => status).sort()).toEqual([201, 201, 400, 400]);
    expect(await count(h.db, 'profiles')).toBe(profiles + 2);
    expect(await mine()).toBeUndefined();
  });

  it('can be revoked when only some of its people came', async () => {
    const shared = await h.owner.createInvite({ uses: 2 });
    const join = () => signIn(h.app, newSubject(), { invite: { code: shared.code, username: newUsername() } });
    expect((await join()).status).toBe(201);
    expect(await h.owner.revokeInvite(shared.id)).toBe(true);
    expect(await join()).toMatchObject({ status: 400, body: { error: 'invalid_or_expired' } });
  });

  it('a stranger who signs in without an invite is refused, and nothing of them is kept', async () => {
    const profiles = await count(h.db, 'profiles');
    const devices = await count(h.db, 'devices');
    const stranger = await signIn(h.app, newSubject());
    expect(stranger).toMatchObject({ status: 400, body: { error: 'no_profile' } });
    expect(stranger.setDevice).toBeUndefined();
    expect(await count(h.db, 'profiles')).toBe(profiles);
    expect(await count(h.db, 'devices')).toBe(devices);
  });

  it('has a limit for each day', async () => {
    const player = await newPlayer(h);
    await h.owner.setCanInvite(player.username, true);
    for (let i = 0; i < INVITE_CREATE_POINTS; i++) expect((await invite(player.cookie)).status).toBe(201);
    expect(await invite(player.cookie)).toMatchObject({ status: 429, body: { error: 'try_later' } });
  });
});
