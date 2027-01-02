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

const invite = (cookie: string | undefined) => call(h.app, 'POST', INVITES_PATH, {}, { cookie });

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
