// Identity spec §10: T-35, the owner's commands (§4.6; packet K8b, B4), against a throwaway PostgreSQL: the module's
// functions, and the entry point src/identity-cli.ts run without a terminal.
import { execFile } from 'node:child_process';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OwnerCommandError } from '../src/modules/identity/index.ts';
import { INVITE_LIFETIME_MS } from '../src/modules/identity/invites.ts';
import {
  checkUsername,
  count,
  DAY_MS,
  devicesOf,
  getMe,
  type Harness,
  newPlayer,
  pointsOf,
  profileExists,
  signIn,
  signUp,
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
  it('invite create, list and revoke; signout deletes every device of the profile; limits reset empties the redemption buckets; a command that makes a code refuses without a terminal; no log line holds a code', async () => {
    // invite create, list, revoke.
    const labelled = await h.owner.createInvite({ label: 'dev' });
    remember(labelled.code);
    expect(labelled.code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(labelled.expiresAt.getTime()).toBe(h.now().getTime() + INVITE_LIFETIME_MS);
    expect(INVITE_LIFETIME_MS).toBe(7 * DAY_MS);
    const plain = await h.owner.createInvite();
    remember(plain.code);
    await expect(h.owner.createInvite({ label: 'x'.repeat(65) })).rejects.toThrow(OwnerCommandError);
    for (const uses of [0, 21, 1.5, Number.NaN])
      await expect(h.owner.createInvite({ uses })).rejects.toThrow(OwnerCommandError);
    const listed = await h.owner.listInvites();
    expect(listed).toEqual(
      expect.arrayContaining([
        { id: labelled.id, label: 'dev', createdAt: h.now(), expiresAt: labelled.expiresAt, uses: 0, maxUses: 1 },
        { id: plain.id, label: null, createdAt: h.now(), expiresAt: plain.expiresAt, uses: 0, maxUses: 1 },
      ]),
    );
    expect(await h.owner.revokeInvite(labelled.id)).toBe(true);
    expect(await h.owner.revokeInvite(labelled.id)).toBe(false);
    expect(await h.owner.revokeInvite('not-a-uuid')).toBe(false);
    expect((await h.owner.listInvites()).map((i) => i.id)).not.toContain(labelled.id);
    expect(await signUp(h.app, { code: labelled.code })).toMatchObject({
      status: 400,
      body: { error: 'invalid_or_expired' },
    });
    // A consumed invite leaves the list too, and cannot be revoked.
    expect((await signUp(h.app, { code: plain.code })).status).toBe(201);
    expect((await h.owner.listInvites()).map((i) => i.id)).not.toContain(plain.id);
    expect(await h.owner.revokeInvite(plain.id)).toBe(false);

    // signout: every device of the profile, in one go; the profile and its account stay.
    const player = await newPlayer(h);
    const laptop = await signIn(h.app, player.subject);
    const other = await newPlayer(h);
    expect(await h.owner.signout(` ${player.username.toUpperCase()} `)).toEqual({
      profileId: player.profileId,
      devices: 2,
    });
    expect(await devicesOf(h.db, player.profileId)).toEqual([]);
    for (const cookie of [player.cookie, laptop.setDevice]) expect((await getMe(h.app, cookie)).status).toBe(404);
    expect(await profileExists(h.db, player.profileId)).toBe(true);
    expect((await getMe(h.app, other.cookie)).status).toBe(200);
    expect(await h.owner.signout('nobody_here')).toBeUndefined();
    expect(await h.owner.signout('!')).toBeUndefined();
    // The person comes back by signing in.
    expect(await signIn(h.app, player.subject)).toMatchObject({ status: 200, body: { profileId: player.profileId } });

    // limits reset: only the redemption buckets.
    await h.owner.resetLimits();
    for (let i = 0; i < 3; i += 1) await signUp(h.app, { code: 'ABCDE-FGHJK-MNPQR-STVWX' }, { cookie: other.cookie });
    const checked = await h.owner.createInvite();
    remember(checked.code);
    expect((await checkUsername(h.app, checked.code, 'free_name')).status).toBe(200);
    expect(await pointsOf(h.db, 'redeem:global')).toBe(3);
    expect(await h.owner.resetLimits()).toBe(2);
    expect(await pointsOf(h.db, 'redeem:global')).toBe(0);
    expect(await pointsOf(h.db, `username_check:${checked.id}`)).toBe(1);

    // The entry point, run without a terminal: commands that make a code refuse and make none; others run.
    const invites = await count(h.db, 'invite_codes');
    for (const args of [
      ['invite', 'create', '--label', 'dev'],
      ['invite', 'create'],
      ['invite', 'create', '--uses', '5', '--label', 'dev'],
    ]) {
      const refused = await runCli(args);
      expect(refused.code, args.join(' ')).toBe(1);
      expect(refused.stderr).toMatch(/terminal/);
      expect(refused.stdout).toBe('');
    }
    expect(await count(h.db, 'invite_codes')).toBe(invites);
    const list = await runCli(['invite', 'list']);
    expect(list.code).toBe(0);
    expect(list.stdout).not.toMatch(/[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}/);
    expect((await runCli(['limits', 'reset'])).code).toBe(0);
    expect((await runCli(['nonsense'])).code).toBe(1);
    expect((await runCli(['invite', 'create', '--uses'])).stderr).not.toMatch(/terminal/);
    expect((await runCli(['invite', 'revoke', 'not-a-uuid'])).code).toBe(1);
    // recover is gone (ADR-0012 §5).
    expect((await runCli(['recover', other.username])).code).toBe(1);

    // No log line holds a code, in either spelling.
    const logs = [...logLines, list.stdout, list.stderr].join('\n');
    expect(logLines.length).toBeGreaterThan(0);
    expect(logs).toMatch(/identity: invite created/);
    for (const code of codes) expect(logs).not.toContain(code);
  });
});
