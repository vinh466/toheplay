// The entry flow on Node (packet K5b, B2 and B12; save sync §7, rule 3; identity §4.1, §4.3, §4.4).
import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../src/store/memory.ts';
import { SyncEngine } from '../src/sync/engine.ts';
import { Entry, needsEntry, newNonce, normalizeCode, readFragment, readTypedCode } from '../src/sync/entry.ts';
import { forgetProfile, switchProfile } from '../src/sync/transactions.ts';
import { Deferred, FakeLocks, FakeServer, fail, G, heldStore, lost, P, quiet, save } from './sync-support.ts';

const INVITE = 'K7M2Q9XRTB4HV8NPZ3WA';
const LINK = 'K7M2Q9XRTB';
const NEW_ID = '9b2e7c1d-4a5f-4c3b-8d2e-1f0a9b8c7d6e';
const OTHER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const NONCE = 'n'.repeat(43);

function entryOn(
  store: MemoryStore,
  server: FakeServer,
  ids: string[] = [NEW_ID, OTHER_ID],
  locks: FakeLocks | undefined = undefined,
) {
  return new Entry({ store, api: server, locks, randomUUID: () => ids.shift() as string, nonce: () => NONCE });
}

const turns = async (n = 50) => {
  for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve));
};

type Answer<K extends keyof FakeServer['script']> = Awaited<ReturnType<FakeServer['script'][K][number]>>;

describe('codes', () => {
  it('reads #invite= and #link= from the fragment, normalised as the server reads them', () => {
    expect(readFragment('#invite=k7m2q-9xrtb-4hv8n-pz3wa')).toEqual({ kind: 'invite', code: INVITE });
    expect(readFragment('#link=K7M2Q%209XRTB')).toEqual({ kind: 'link', code: LINK });
    expect(readFragment('#other=1')).toBeUndefined();
    expect(readFragment('')).toBeUndefined();
  });

  it('tells a typed invite (20) from a link code (10) after Crockford normalisation', () => {
    expect(normalizeCode('k7m2q-9xrtb IlOo')).toBe('K7M2Q9XRTB1100');
    expect(readTypedCode('k7m2q 9xrtb 4hv8n pz3wa')).toEqual({ kind: 'invite', code: INVITE });
    expect(readTypedCode('k7m2q-9xrtb')).toEqual({ kind: 'link', code: LINK });
    expect(readTypedCode('K7M2Q9XRT')).toBeUndefined();
    expect(readTypedCode('K7M2Q9XRTU')).toBeUndefined();
  });

  it('draws a nonce of 32 random bytes, base64url', () => {
    const nonce = newNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newNonce()).not.toBe(nonce);
  });
});

describe('rule 3: the device plays only once it holds its profile on the server', () => {
  it('needs the entry flow without a profile, or with a local one', () => {
    expect(needsEntry(undefined)).toBe(true);
    expect(needsEntry({ id: P, username: null, server: 'local' })).toBe(true);
    expect(needsEntry({ id: P, username: 'mai', server: 'created' })).toBe(false);
  });

  it('writes a local profile before the redemption, reuses its id, and marks it created only on success', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    const answer = new Deferred<Answer<'redeemInvite'>>();
    server.script.redeemInvite.push(() => answer.promise);
    const entry = entryOn(store, server);
    const pending = entry.redeemInvite(INVITE, ' Mai ');
    await new Promise((resolve) => setImmediate(resolve));
    const local = store.current;
    expect(local).toMatchObject({ username: null, server: 'local' });
    expect(server.redeemBodies).toEqual([{ code: INVITE, username: 'Mai', profileId: local?.id, nonce: NONCE }]);
    answer.resolve({ ok: true, status: 201, body: { profileId: local?.id as string, username: 'mai', avatar: 'a' } });
    expect(await pending).toEqual({ kind: 'joined', profile: { id: local?.id, username: 'mai', server: 'created' } });
    expect(store.current).toEqual({ id: local?.id, username: 'mai', server: 'created' });
  });
});

describe('the invite (B2)', () => {
  it('sends the first redemption alone: no second request, and no username check, until it answers', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    const answer = new Deferred<Answer<'redeemInvite'>>();
    server.script.redeemInvite.push(() => answer.promise);
    const entry = entryOn(store, server);
    const first = entry.redeemInvite(INVITE, 'mai');
    const second = entry.redeemInvite(INVITE, 'mai');
    expect(await entry.checkUsername(INVITE, 'mai')).toBe('unknown');
    await new Promise((resolve) => setImmediate(resolve));
    expect(entry.redeeming).toBe(true);
    expect(server.calls).toEqual(['redeemInvite']);
    answer.resolve({
      ok: true,
      status: 201,
      body: { profileId: store.current?.id as string, username: 'mai', avatar: 'a' },
    });
    expect(await first).toMatchObject({ kind: 'joined' });
    expect(await second).toMatchObject({ kind: 'joined' });
    expect(server.calls).toEqual(['redeemInvite']);
  });

  it('a retry after a lost answer sends the same body, nonce included', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    server.script.redeemInvite.push(async () => lost());
    const entry = entryOn(store, server);
    expect(await entry.redeemInvite(INVITE, 'mai')).toEqual({ kind: 'offline' });
    expect(await entry.redeemInvite(INVITE, 'mai')).toMatchObject({ kind: 'joined' });
    expect(server.redeemBodies).toHaveLength(2);
    expect(server.redeemBodies[1]).toEqual(server.redeemBodies[0]);
  });

  it('409 profile_id_taken: a new id, then redeem again, once', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    server.script.redeemInvite.push(
      async () => fail(409, 'profile_id_taken'),
      async () => fail(409, 'profile_id_taken'),
    );
    const entry = entryOn(store, server);
    // A second clash in a row is not the player's fault: the retry button tries again.
    expect(await entry.redeemInvite(INVITE, 'mai')).toEqual({ kind: 'offline' });
    const ids = server.redeemBodies.map((body) => (body as { profileId: string }).profileId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(NEW_ID);
    expect(ids[0]).not.toBe(NEW_ID);
    expect(store.current).toEqual({ id: NEW_ID, username: null, server: 'local' });
  });

  it('maps every other answer to its outcome', async () => {
    const cases: [Answer<'redeemInvite'>, unknown][] = [
      [fail(409, 'username_taken'), { kind: 'username-taken' }],
      [fail(400, 'invalid_or_expired'), { kind: 'invalid-code' }],
      [fail(400, 'invalid_request'), { kind: 'malformed' }],
      [fail(429, 'try_later', { error: 'try_later', retryAfter: 42 }, 42), { kind: 'try-later', retryAfter: 42 }],
      [fail(403, 'forbidden'), { kind: 'offline' }],
      [fail(503, 'unavailable'), { kind: 'offline' }],
      [lost(), { kind: 'offline' }],
    ];
    for (const [answer, outcome] of cases) {
      const server = new FakeServer(undefined);
      server.script.redeemInvite.push(async () => answer);
      expect(await entryOn(new MemoryStore(), server).redeemInvite(INVITE, 'mai')).toEqual(outcome);
    }
  });

  it('checks a username, and never again after the code answers invalid_or_expired', async () => {
    const server = new FakeServer(undefined);
    server.script.checkUsername.push(
      async () => ({ ok: true, status: 200, body: { available: false } }) as const,
      async () => fail(400, 'invalid_or_expired'),
    );
    const entry = entryOn(new MemoryStore(), server);
    expect(await entry.checkUsername(INVITE, 'ab')).toBe('malformed');
    expect(await entry.checkUsername(INVITE, 'mai')).toBe('taken');
    expect(await entry.checkUsername(INVITE, 'mai2')).toBe('invalid-code');
    expect(await entry.checkUsername(INVITE, 'mai3')).toBe('invalid-code');
    expect(server.calls).toEqual(['checkUsername', 'checkUsername']);
  });

  it('on a device holding profile A: warns first, keeps A until the answer, then switches (B12)', async () => {
    const store = heldStore();
    await save(store, { taps: 1 });
    const saved = await save(store, { n: 1 }, 'pushed');
    store.putRecord({ ...saved, unpushed: 0, base: 3 });
    const server = new FakeServer();
    const answer = new Deferred<Answer<'redeemInvite'>>();
    server.script.redeemInvite.push(() => answer.promise);
    const entry = entryOn(store, server);
    expect(await entry.switchWarning()).toEqual({ username: 'mai', unsynced: 1 });

    const pending = entry.redeemInvite(INVITE, 'lan');
    await new Promise((resolve) => setImmediate(resolve));
    expect(server.redeemBodies[0]).toMatchObject({ profileId: NEW_ID });
    expect(store.current?.id).toBe(P);
    answer.resolve({ ok: true, status: 201, body: { profileId: NEW_ID, username: 'lan', avatar: 'a' } });
    expect(await pending).toMatchObject({ kind: 'joined' });
    expect(store.current).toEqual({ id: NEW_ID, username: 'lan', server: 'created' });
    expect([...store.records.values()]).toEqual([]);
    expect(await store.setAsideSaves(P, G)).toMatchObject([{ data: { taps: 1 }, reason: 'switched-profile' }]);
    expect(await store.setAsideSaves(P, 'pushed')).toEqual([]);
  });
});

describe('the link code (B2)', () => {
  it('takes the profile it names; a device holding another one switches (B12)', async () => {
    const store = heldStore();
    await save(store, { taps: 2 });
    const server = new FakeServer();
    server.script.redeemLinkCode.push(
      async () => ({ ok: true, status: 200, body: { profileId: OTHER_ID, username: 'lan', avatar: 'a' } }) as const,
    );
    const entry = entryOn(store, server);
    expect(await entry.redeemLinkCode(LINK)).toEqual({
      kind: 'joined',
      profile: { id: OTHER_ID, username: 'lan', server: 'created' },
    });
    expect(server.redeemBodies).toEqual([{ code: LINK }]);
    expect(store.current).toEqual({ id: OTHER_ID, username: 'lan', server: 'created' });
    expect(await store.setAsideSaves(P, G)).toMatchObject([{ data: { taps: 2 }, reason: 'switched-profile' }]);
  });

  it('a link code for the profile already held changes nothing but the profile', async () => {
    const store = heldStore();
    await save(store, { taps: 2 });
    const server = new FakeServer();
    server.script.redeemLinkCode.push(
      async () => ({ ok: true, status: 200, body: { profileId: P, username: 'mai', avatar: 'a' } }) as const,
    );
    expect(await entryOn(store, server).redeemLinkCode(LINK)).toMatchObject({ kind: 'joined' });
    expect(await store.record(P, G)).toMatchObject({ data: { taps: 2 }, unpushed: 1 });
    expect(await store.setAsideSaves(P, G)).toEqual([]);
  });

  it('an invalid code is said once and not sent again', async () => {
    const server = new FakeServer(undefined);
    const entry = entryOn(new MemoryStore(), server);
    expect(await entry.redeemLinkCode(LINK)).toEqual({ kind: 'invalid-code' });
  });
});

describe('B12 and B13 transactions', () => {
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

describe('review round 2', () => {
  it('M1: a retry after a lost answer sends the same body even when the device lost its profile meanwhile', async () => {
    const store = heldStore();
    const server = new FakeServer();
    server.script.redeemInvite.push(async () => lost());
    const entry = entryOn(store, server);
    expect(await entry.redeemInvite(INVITE, 'lan')).toEqual({ kind: 'offline' });
    // The server had switched the device; a pull's getMe then dropped profile A (identity §4.4, step 3).
    store.setProfile(undefined);
    expect(entry.pinnedUsername(INVITE)).toBe('lan');
    expect(await entry.redeemInvite(INVITE, 'something-else')).toMatchObject({ kind: 'joined' });
    expect(server.redeemBodies).toHaveLength(2);
    expect(server.redeemBodies[1]).toEqual(server.redeemBodies[0]);
    expect(server.redeemBodies[0]).toMatchObject({ profileId: NEW_ID, username: 'lan', nonce: NONCE });
  });

  it('M1: after a definitive answer (username taken), the player may send another username, on the same id', async () => {
    const store = new MemoryStore();
    const server = new FakeServer(undefined);
    server.script.redeemInvite.push(async () => fail(409, 'username_taken'));
    const entry = entryOn(store, server);
    expect(await entry.redeemInvite(INVITE, 'mai')).toEqual({ kind: 'username-taken' });
    expect(entry.pinnedUsername(INVITE)).toBeUndefined();
    expect(await entry.redeemInvite(INVITE, 'mai2')).toMatchObject({ kind: 'joined' });
    const [first, second] = server.redeemBodies as { profileId: string; username: string }[];
    expect(second?.username).toBe('mai2');
    expect(second?.profileId).toBe(first?.profileId);
  });

  it('M2: on a device holding A, no request of the engine runs during the switch, and none for A after it', async () => {
    const locks = new FakeLocks();
    const store = heldStore();
    const server = new FakeServer();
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
    const answer = new Deferred<Awaited<ReturnType<FakeServer['redeemInvite']>>>();
    server.script.redeemInvite.push(() => answer.promise);
    const entry = entryOn(store, server, [NEW_ID], locks);
    const pending = entry.redeemInvite(INVITE, 'lan');
    await turns();
    const before = server.calls.length;
    await save(store, { taps: 1 });
    engine.onVisible();
    await turns();
    expect(server.calls.slice(before)).toEqual([]);
    answer.resolve({ ok: true, status: 201, body: { profileId: NEW_ID, username: 'lan', avatar: 'a' } });
    expect(await pending).toMatchObject({ kind: 'joined' });
    await turns();
    // A's queued push and pull were not sent: the device holds B by the time the lock is free.
    expect(server.calls.slice(before)).toEqual([]);
    expect(locks.taken).toContain('tohe-sync:exclusive');
    engine.stop();
  });

  it('L3: a dead code does not make the next code dead', async () => {
    const server = new FakeServer(undefined);
    server.script.checkUsername.push(async () => fail(400, 'invalid_or_expired'));
    const entry = entryOn(new MemoryStore(), server);
    expect(await entry.checkUsername(INVITE, 'mai')).toBe('invalid-code');
    const next = 'A7M2Q9XRTB4HV8NPZ3WA';
    expect(await entry.checkUsername(next, 'mai')).toBe('available');
    expect(entry.isDead(INVITE)).toBe(true);
    expect(entry.isDead(next)).toBe(false);
    expect(await entry.redeemInvite(next, 'mai')).toMatchObject({ kind: 'joined' });
  });
});
