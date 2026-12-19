// The entry flow on Node (packet identity-oidc, O6; save sync §7, rule 3; identity §4.1, §4.3, §4.4).
import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/store/memory.ts';
import { SyncEngine } from '../src/sync/engine.ts';
import {
  finishSignIn,
  needsEntry,
  normalizeCode,
  type PendingInvite,
  type PendingStore,
  readFragment,
  readTypedCode,
  signOut,
  startSignIn,
  switchWarning,
  UsernameChecker,
} from '../src/sync/entry.ts';
import { forgetProfile, switchProfile } from '../src/sync/transactions.ts';
import { Deferred, FakeLocks, FakeServer, fail, G, heldStore, lost, P, quiet, save } from './sync-support.ts';

const INVITE = 'K7M2Q9XRTB4HV8NPZ3WA';
const OTHER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const QUERY = 'code=c&state=s';

class MemoryPending implements PendingStore {
  value: PendingInvite | undefined;
  read() {
    return this.value;
  }
  write(invite: PendingInvite) {
    this.value = invite;
  }
  clear() {
    this.value = undefined;
  }
}

function options(store: MemoryStore, server: FakeServer, locks?: FakeLocks) {
  return { store, api: server, locks, pending: new MemoryPending() };
}

const turns = async (n = 50) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
};

describe('codes', () => {
  it('reads #invite= from the fragment, normalised as the server reads it; nothing else', () => {
    expect(readFragment('#invite=k7m2q-9xrtb-4hv8n-pz3wa')).toBe(INVITE);
    expect(readFragment('#invite=K7M2Q%209XRTB-4HV8N-PZ3WA')).toBe(INVITE);
    expect(readFragment('#link=K7M2Q9XRTB')).toBeUndefined();
    expect(readFragment('#other=1')).toBeUndefined();
    expect(readFragment('')).toBeUndefined();
  });

  it('reads a typed invite after Crockford normalisation; any other length is refused', () => {
    expect(normalizeCode('k7m2q-9xrtb IlOo')).toBe('K7M2Q9XRTB1100');
    expect(readTypedCode('k7m2q 9xrtb 4hv8n pz3wa')).toBe(INVITE);
    expect(readTypedCode('k7m2q-9xrtb')).toBeUndefined();
    expect(readTypedCode('K7M2Q9XRTB4HV8NPZ3WU')).toBeUndefined();
  });
});

describe('rule 3: the device plays only once it holds its profile on the server', () => {
  it('needs the entry flow without a profile, or with a local one', () => {
    expect(needsEntry(undefined)).toBe(true);
    expect(needsEntry({ id: P, username: null, server: 'local' })).toBe(true);
    expect(needsEntry({ id: P, username: 'mai', server: 'created' })).toBe(false);
  });
});

describe('starting a sign-in', () => {
  it('keeps the invite and the trimmed username for the way back, and answers the provider URL', async () => {
    const server = new FakeServer(undefined);
    const o = options(new MemoryStore(), server);
    expect(await startSignIn(o, { code: INVITE, username: ' Mai ' })).toEqual({
      kind: 'redirect',
      url: 'https://idp.test/authorize?state=s',
    });
    expect(o.pending.value).toEqual({ code: INVITE, username: 'Mai' });
  });

  it('without an invite, drops one left from an earlier try', async () => {
    const o = options(new MemoryStore(), new FakeServer(undefined));
    o.pending.write({ code: INVITE, username: 'mai' });
    expect((await startSignIn(o)).kind).toBe('redirect');
    expect(o.pending.value).toBeUndefined();
  });

  it('refuses a malformed invite or username before asking the server; a 503 or a lost answer is offline', async () => {
    const server = new FakeServer(undefined);
    const o = options(new MemoryStore(), server);
    expect(await startSignIn(o, { code: 'ABC', username: 'mai' })).toEqual({ kind: 'malformed' });
    expect(await startSignIn(o, { code: INVITE, username: 'm' })).toEqual({ kind: 'malformed' });
    expect(server.calls).toEqual([]);
    server.script.startSignIn.push(async () => fail(503, 'unavailable'));
    expect(await startSignIn(o)).toEqual({ kind: 'offline' });
    server.script.startSignIn.push(async () => lost());
    expect(await startSignIn(o)).toEqual({ kind: 'offline' });
  });
});

describe('finishing a sign-in', () => {
  it('sends the query with the kept invite once, writes the profile as created, and forgets the invite', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    const o = options(store, server);
    o.pending.write({ code: INVITE, username: 'Mai' });
    const { outcome, invite } = await finishSignIn(o, QUERY);
    expect(server.finishBodies).toEqual([{ query: QUERY, invite: { code: INVITE, username: 'Mai' } }]);
    const id = server.account?.profileId as string;
    expect(outcome).toEqual({ kind: 'joined', profile: { id, username: 'mai', server: 'created' }, created: true });
    expect(invite).toEqual({ code: INVITE, username: 'Mai' });
    expect(store.current).toEqual({ id, username: 'mai', server: 'created' });
    expect(o.pending.value).toBeUndefined();
  });

  it('an account that holds a profile signs in without an invite', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    server.account = { profileId: OTHER_ID, username: 'lan' };
    const { outcome } = await finishSignIn(options(store, server), QUERY);
    expect(outcome).toMatchObject({ kind: 'joined', created: false, profile: { id: OTHER_ID } });
    expect(server.finishBodies).toEqual([{ query: QUERY }]);
  });

  it('maps every refusal to its outcome, and leaves the device as it was', async () => {
    const cases = [
      [fail(400, 'no_profile'), { kind: 'no-profile' }],
      [fail(400, 'sign_in_failed'), { kind: 'sign-in-failed' }],
      [fail(400, 'invalid_or_expired'), { kind: 'invalid-code' }],
      [fail(400, 'invalid_request'), { kind: 'malformed' }],
      [fail(409, 'username_taken'), { kind: 'username-taken' }],
      [fail(429, 'try_later', undefined, 42), { kind: 'try-later', retryAfter: 42 }],
      [fail(503, 'unavailable'), { kind: 'offline' }],
      [fail(403, 'forbidden'), { kind: 'offline' }],
      [lost(), { kind: 'offline' }],
    ] as const;
    for (const [answer, expected] of cases) {
      const store = heldStore();
      const server = new FakeServer();
      server.script.finishSignIn.push(async () => answer);
      expect((await finishSignIn(options(store, server), QUERY)).outcome, answer.error).toEqual(expected);
      expect(store.current).toEqual({ id: P, username: 'mai', server: 'created' });
    }
  });

  it('on a device holding A, a sign-in as B sets aside A’s unpushed saves and holds B', async () => {
    const store = heldStore();
    await save(store, { taps: 3 });
    const server = new FakeServer();
    server.account = { profileId: OTHER_ID, username: 'lan' };
    expect(await switchWarning(store)).toEqual({ username: 'mai', unsynced: 1 });
    const { outcome } = await finishSignIn(options(store, server), QUERY);
    expect(outcome).toMatchObject({ kind: 'joined', profile: { id: OTHER_ID } });
    expect(store.current?.id).toBe(OTHER_ID);
    expect((await store.setAsideSaves(P, G)).map((s) => [s.data, s.reason])).toEqual([
      [{ taps: 3 }, 'switched-profile'],
    ]);
    expect(await store.record(P, G)).toBeUndefined();
  });

  it('signing in again as the profile already held keeps its saves', async () => {
    const store = heldStore();
    await save(store, { taps: 3 });
    const server = new FakeServer();
    server.account = { profileId: P, username: 'mai' };
    expect((await finishSignIn(options(store, server), QUERY)).outcome).toMatchObject({ kind: 'joined' });
    expect((await store.record(P, G))?.data).toEqual({ taps: 3 });
    expect(await store.setAsideSaves(P, G)).toEqual([]);
  });

  it('on a device holding A, no request of the engine runs during the finish, and none for A after it', async () => {
    const locks = new FakeLocks();
    const store = heldStore();
    const server = new FakeServer();
    server.account = { profileId: OTHER_ID, username: 'lan' };
    const engine = new SyncEngine({
      store,
      api: server,
      locks,
      online: () => true,
      gameVersion: () => '1.0.0',
      log: quiet,
    });
    engine.start(P);
    await turns();
    const answer = new Deferred<Awaited<ReturnType<FakeServer['finishSignIn']>>>();
    server.script.finishSignIn.push(() => answer.promise);
    const pending = finishSignIn(options(store, server, locks), QUERY);
    await turns();
    const before = server.calls.length;
    await save(store, { taps: 1 });
    engine.onVisible();
    await turns();
    expect(server.calls.slice(before)).toEqual([]);
    answer.resolve({
      ok: true,
      status: 200,
      body: { profileId: OTHER_ID, username: 'lan', avatar: 'avatar-1', created: false },
    });
    expect((await pending).outcome).toMatchObject({ kind: 'joined' });
    await turns();
    // A's queued push and pull were not sent: the device holds B by the time the lock is free.
    expect(server.calls.slice(before)).toEqual([]);
    expect(locks.taken).toContain('tohe-sync:exclusive');
    engine.stop();
  });
});

describe('the username check', () => {
  it('answers available or taken; a dead invite is never checked again, and does not make the next one dead', async () => {
    const server = new FakeServer(undefined);
    const checker = new UsernameChecker(server);
    expect(await checker.check(INVITE, 'm')).toBe('malformed');
    expect(server.calls).toEqual([]);
    server.script.checkUsername.push(async () => ({ ok: true, status: 200, body: { available: false } }) as const);
    expect(await checker.check(INVITE, 'mai')).toBe('taken');
    server.script.checkUsername.push(async () => fail(400, 'invalid_or_expired'));
    expect(await checker.check(INVITE, 'mai')).toBe('invalid-code');
    expect(await checker.check(INVITE, 'mai2')).toBe('invalid-code');
    expect(server.calls.filter((c) => c === 'checkUsername')).toHaveLength(2);
    expect(checker.isDead(INVITE)).toBe(true);
    const next = 'A7M2Q9XRTB4HV8NPZ3WA';
    expect(await checker.check(next, 'mai')).toBe('available');
    server.script.checkUsername.push(async () => lost());
    expect(await checker.check(next, 'mai')).toBe('unknown');
  });
});

describe('signing out', () => {
  it('asks the server first, then sets the unpushed saves aside and removes the profile, under tohe-sync exclusive', async () => {
    const locks = new FakeLocks();
    const store = heldStore();
    await save(store, { taps: 5 });
    const server = new FakeServer();
    expect(await signOut({ store, api: server, locks })).toEqual({ kind: 'signed-out', setAside: 1 });
    expect(server.calls).toContain('signOut');
    expect(store.current).toBeUndefined();
    expect((await store.setAsideSaves(P, G)).map((s) => s.data)).toEqual([{ taps: 5 }]);
    expect(locks.taken).toContain('tohe-sync:exclusive');
  });

  it('without the network the device stays signed in, its saves untouched', async () => {
    const store = heldStore();
    await save(store, { taps: 5 });
    const server = new FakeServer();
    for (const answer of [lost(), fail(503, 'unavailable')]) {
      server.script.signOut.push(async () => answer);
      expect(await signOut({ store, api: server, locks: undefined })).toEqual({ kind: 'offline' });
    }
    expect(store.current?.id).toBe(P);
    expect((await store.record(P, G))?.data).toEqual({ taps: 5 });
  });
});

describe('the switch and delete transactions', () => {
  it('the switch sets aside every unpushed record of A (cap of 3), deletes A’s records, and sets B', async () => {
    const store = heldStore();
    for (let i = 0; i < 3; i++) await store.setAside(P, G, { old: i }, 'conflict');
    await save(store, { taps: 9 });
    const kept = await store.transaction((tx) =>
      switchProfile(tx, { id: OTHER_ID, username: 'lan', server: 'created' }),
    );
    expect(kept).toBe(1);
    expect((await store.setAsideSaves(P, G)).map((s) => s.data)).toEqual([{ old: 1 }, { old: 2 }, { taps: 9 }]);
    expect(await store.record(P, G)).toBeUndefined();
    expect(store.current?.id).toBe(OTHER_ID);
  });

  it('deleting the profile removes its records, its set-aside saves and meta.profile', async () => {
    const store = heldStore();
    await save(store, { taps: 9 });
    await store.setAside(P, G, { old: 1 }, 'conflict');
    await store.transaction((tx) => forgetProfile(tx, P));
    expect(store.records.size).toBe(0);
    expect(store.setAsides).toEqual([]);
    expect(store.current).toBeUndefined();
  });
});
