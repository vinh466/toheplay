// Identity spec §10: T-35, the owner's commands (§4.6; packet K8b, B4), against a throwaway PostgreSQL: the module's
// functions, and the entry point src/identity-cli.ts run without a terminal.
import { execFile } from 'node:child_process';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OwnerCommandError } from '../src/modules/identity/index.ts';
import { INVITE_LIFETIME_MS } from '../src/modules/identity/owner.ts';
import {
  count,
  createLinkCode,
  DAY_MS,
  devicesOf,
  getMe,
  type Harness,
  newPlayer,
  pointsOf,
  profileExists,
  redeem,
  redeemLinkCode,
  startHarness,
} from './support/identity-harness.ts';
import { PLAYERS_ORIGIN, TEST_CODE_KEY } from './support/settings.ts';

let h: Harness;
// Every log line of the app and the owner's commands, as written.
const logLines: string[] = [];
// Every code made in this file, as shown and without its dashes.
const codes: string[] = [];

function remember(code: string | undefined): string {
  if (code === undefined) throw new Error('no code');
  codes.push(code, code.replaceAll('-', ''));
  return code;
}

beforeAll(async () => {
  const sink = new Writable({
    write(chunk, _encoding, done) {
      logLines.push(String(chunk));
      done();
    },
  });
  h = await startHarness({ logger: pino({ level: 'info' }, sink) });
});

afterAll(async () => {
  await h?.stop();
});

beforeEach(async () => {
  await h.owner.resetLimits();
});

const CLI = fileURLToPath(new URL('../src/identity-cli.ts', import.meta.url));

// Runs the entry point as the owner would, but with stdout a pipe: not a terminal.
async function runCli(args: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [CLI, ...args], {
      env: {
        PATH: process.env.PATH ?? '',
        DATABASE_URL: h.container.getConnectionUri(),
        TOHE_IDENTITY_CODE_KEY: TEST_CODE_KEY.toString('base64url'),
        TOHE_PLAYERS_ORIGIN: PLAYERS_ORIGIN,
      },
      timeout: 20_000,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' };
  }
}

describe('owner-cli.int', () => {
  it('invite create, list and revoke; recover makes a 7-day link code; signout deletes every device and live link code of the profile; limits reset empties the redemption buckets; a command that makes a code refuses without a terminal; no log line holds a code', async () => {
    // invite create, list, revoke.
    const labelled = await h.owner.createInvite({ label: 'dev' });
    remember(labelled.code);
    expect(labelled.code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(labelled.expiresAt.getTime()).toBe(h.now().getTime() + INVITE_LIFETIME_MS);
    expect(INVITE_LIFETIME_MS).toBe(7 * DAY_MS);
    const plain = await h.owner.createInvite();
    remember(plain.code);
    await expect(h.owner.createInvite({ label: 'x'.repeat(65) })).rejects.toThrow(OwnerCommandError);
    const listed = await h.owner.listInvites();
    expect(listed).toEqual(
      expect.arrayContaining([
        { id: labelled.id, label: 'dev', createdAt: h.now(), expiresAt: labelled.expiresAt },
        { id: plain.id, label: null, createdAt: h.now(), expiresAt: plain.expiresAt },
      ]),
    );
    expect(await h.owner.revokeInvite(labelled.id)).toBe(true);
    expect(await h.owner.revokeInvite(labelled.id)).toBe(false);
    expect(await h.owner.revokeInvite('not-a-uuid')).toBe(false);
    expect((await h.owner.listInvites()).map((i) => i.id)).not.toContain(labelled.id);
    expect(await redeem(h.app, { code: labelled.code })).toMatchObject({
      status: 400,
      body: { error: 'invalid_or_expired' },
    });
    // A consumed invite leaves the list too, and cannot be revoked.
    expect((await redeem(h.app, { code: plain.code })).status).toBe(201);
    expect((await h.owner.listInvites()).map((i) => i.id)).not.toContain(plain.id);
    expect(await h.owner.revokeInvite(plain.id)).toBe(false);

    // recover: a 7-day owner link code, with the profile's creation date.
    const player = await newPlayer(h);
    const created = h.now();
    h.advance(3);
    const recovery = await h.owner.recover(` ${player.username.toUpperCase()} `);
    remember(recovery?.code);
    expect(recovery).toEqual({
      profileId: player.profileId,
      code: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/),
      expiresAt: new Date(h.now().getTime() + 7 * DAY_MS),
      profileCreatedAt: created,
    });
    expect(await h.owner.recover('nobody_here')).toBeUndefined();
    expect(await h.owner.recover('!')).toBeUndefined();
    const recovered = await redeemLinkCode(h.app, recovery?.code ?? '');
    expect(recovered).toMatchObject({ status: 200, body: { profileId: player.profileId } });

    // signout: every device and every live link code of the profile, in one go; the profile stays.
    const deviceCode = (await createLinkCode(h.app, player.cookie)).body as { code: string };
    remember(deviceCode.code);
    const ownerCode = await h.owner.recover(player.username);
    remember(ownerCode?.code);
    const other = await newPlayer(h);
    expect(await h.owner.signout(player.username)).toEqual({
      profileId: player.profileId,
      devices: 2,
      linkCodes: 2,
    });
    expect(await devicesOf(h.db, player.profileId)).toEqual([]);
    for (const cookie of [player.cookie, recovered.setDevice]) expect((await getMe(h.app, cookie)).status).toBe(404);
    for (const code of [deviceCode.code, ownerCode?.code ?? '']) {
      expect((await redeemLinkCode(h.app, code)).status).toBe(400);
    }
    expect(await profileExists(h.db, player.profileId)).toBe(true);
    expect((await getMe(h.app, other.cookie)).status).toBe(200);
    expect(await h.owner.signout('nobody_here')).toBeUndefined();
    // The person comes back with `recover`.
    const back = await h.owner.recover(player.username);
    remember(back?.code);
    expect((await redeemLinkCode(h.app, back?.code ?? '')).status).toBe(200);

    // limits reset: only the redemption buckets.
    await h.owner.resetLimits();
    for (let i = 0; i < 3; i += 1) await redeemLinkCode(h.app, 'ABCDE-FGHJK', other.cookie);
    const linkIssue = await pointsOf(h.db, `link_issue:${player.profileId}`);
    expect(linkIssue).toBeGreaterThan(0);
    expect(await pointsOf(h.db, 'redeem:global')).toBe(3);
    expect(await h.owner.resetLimits()).toBe(2);
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    expect(await pointsOf(h.db, `link_issue:${player.profileId}`)).toBe(linkIssue);

    // The entry point, run without a terminal: commands that make a code refuse and make none; others run.
    const invites = await count(h.db, 'invite_codes');
    const links = await count(h.db, 'link_codes');
    for (const args of [
      ['invite', 'create', '--label', 'dev'],
      ['invite', 'create'],
      ['recover', other.username],
    ]) {
      const refused = await runCli(args);
      expect(refused.code, args.join(' ')).toBe(1);
      expect(refused.stderr).toMatch(/terminal/);
      expect(refused.stdout).toBe('');
    }
    expect(await count(h.db, 'invite_codes')).toBe(invites);
    expect(await count(h.db, 'link_codes')).toBe(links);
    const list = await runCli(['invite', 'list']);
    expect(list.code).toBe(0);
    expect(list.stdout).not.toMatch(/[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}/);
    expect((await runCli(['limits', 'reset'])).code).toBe(0);
    expect((await runCli(['nonsense'])).code).toBe(1);
    expect((await runCli(['invite', 'revoke', 'not-a-uuid'])).code).toBe(1);

    // No log line holds a code, in either spelling.
    const logs = [...logLines, list.stdout, list.stderr].join('\n');
    expect(logLines.length).toBeGreaterThan(0);
    expect(logs).toMatch(/identity: invite created/);
    expect(logs).toMatch(/identity: recovery link code made/);
    for (const code of codes) expect(logs).not.toContain(code);
  });
});
