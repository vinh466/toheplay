// Identity spec §10: T-91, what identity stores (§3, §6; TH-18), against a throwaway PostgreSQL.
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkUsername,
  createLinkCode,
  deleteMe,
  getMe,
  type Harness,
  newNonce,
  newUsername,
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

const ADDRESSES = ['203.0.113.9', '2001:db8:42::7', '198.51.100.23'];

describe('storage.int', () => {
  it('after every flow runs, no identity table holds a plaintext credential or code, and no column or limiter key holds an IP address', async () => {
    const secrets: string[] = [];
    const keep = (value: string | undefined) => {
      if (value === undefined || value === '') throw new Error('expected a secret');
      secrets.push(value);
      if (value.includes('-')) secrets.push(value.replaceAll('-', ''));
      return value;
    };
    const from = (i: number) => ({ forwardedFor: ADDRESSES[i % ADDRESSES.length] ?? '' });

    // Invites, a replay, a username check, link codes, a switch, the owner's recovery and sign-out, a delete, failures.
    const invite = await h.owner.createInvite({ label: 'storage' });
    keep(invite.code);
    const nonce = keep(newNonce());
    const body = { code: invite.code, username: newUsername(), profileId: randomUUID(), nonce };
    expect((await checkUsername(h.app, invite.code, body.username, from(0))).status).toBe(200);
    const first = await redeem(h.app, body, from(1));
    keep(first.setDevice);
    const replay = await redeem(h.app, body, from(2));
    const cookie = keep(replay.setDevice);
    const link = (await createLinkCode(h.app, cookie)).body as { code: string };
    keep(link.code);
    const linked = await redeemLinkCode(h.app, link.code, undefined, from(0));
    keep(linked.setDevice);
    const second = await h.owner.createInvite();
    keep(second.code);
    const other = await redeem(h.app, { code: second.code, nonce: keep(newNonce()) }, from(1));
    const otherCookie = keep(other.setDevice);
    const switchCode = (await createLinkCode(h.app, cookie)).body as { code: string };
    keep(switchCode.code);
    const switched = await redeemLinkCode(h.app, switchCode.code, otherCookie, from(2));
    keep(switched.setDevice);
    const recovery = await h.owner.recover(body.username);
    keep(recovery?.code);
    const pending = (await createLinkCode(h.app, cookie)).body as { code: string };
    keep(pending.code);
    await h.owner.signout(body.username);
    const third = await h.owner.createInvite();
    keep(third.code);
    const leaving = await redeem(h.app, { code: third.code, nonce: keep(newNonce()) }, from(0));
    keep(leaving.setDevice);
    const leavingName = (leaving.body as { username: string }).username;
    expect((await getMe(h.app, leaving.setDevice, from(1))).status).toBe(200);
    expect((await deleteMe(h.app, leavingName, leaving.setDevice)).status).toBe(204);
    for (let i = 0; i < 3; i += 1) {
      expect((await redeem(h.app, { code: 'ABCDE-FGHJK-MNPQR-STVWX' }, from(i))).status).toBe(400);
      expect((await redeemLinkCode(h.app, 'ABCDE-FGHJK', switched.setDevice, from(i))).status).toBe(400);
    }
    expect(secrets.length).toBeGreaterThan(15);

    // Every row of every identity table, as text: bytea shows as hex, so a stored secret would show in some form.
    const { rows: tables } = await sql<{ table_name: string }>`
      select table_name from information_schema.tables
      where table_schema = 'tohe_identity' and table_type = 'BASE TABLE' order by table_name`.execute(h.db);
    expect(tables.map((t) => t.table_name)).toEqual(
      expect.arrayContaining(['devices', 'invite_codes', 'link_codes', 'outbox', 'profiles', 'rate_limits']),
    );
    let dump = '';
    for (const { table_name } of tables) {
      const { rows } = await sql<{ row: string }>`
        select row_to_json(t)::text as row from ${sql.table(`tohe_identity.${table_name}`)} t`.execute(h.db);
      dump += `${rows.map((r) => r.row).join('\n')}\n`;
    }
    expect(dump.length).toBeGreaterThan(1000);
    for (const secret of secrets) {
      expect(dump).not.toContain(secret);
      expect(dump.toLowerCase()).not.toContain(Buffer.from(secret, 'utf8').toString('hex'));
      if (/^[A-Za-z0-9_-]{43}$/.test(secret)) {
        expect(dump.toLowerCase()).not.toContain(Buffer.from(secret, 'base64url').toString('hex'));
      }
    }
    for (const address of [...ADDRESSES, '127.0.0.1', '::1']) expect(dump).not.toContain(address);

    // No column is made to hold an address, a user agent or a fingerprint.
    const { rows: columns } = await sql<{ column_name: string }>`
      select column_name from information_schema.columns where table_schema = 'tohe_identity'`.execute(h.db);
    for (const { column_name } of columns) {
      expect(column_name).not.toMatch(/(^|_)(ip|ips|address|addr|remote|forwarded|agent|ua|fingerprint)(_|$)/);
    }
    // Every limiter key is one of §6's, keyed by an id.
    const { rows: keys } = await sql<{ key: string }>`select key from tohe_identity.rate_limits`.execute(h.db);
    const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
    expect(keys.length).toBeGreaterThan(0);
    for (const { key } of keys) {
      expect(key).toMatch(new RegExp(`^(redeem:global|(redeem:dev|username_check|link_issue|save_push):${uuid})$`));
    }
  });
});
