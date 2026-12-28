// The sync engine on Node (packet K5b, B1, B4–B9): the in-memory store, a fake API that keeps saves by save sync §4,
// and fake timers. Each `describe` names the rule of save sync §7 it proves.
import { pushBody } from '@toheplay/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PULL_BEFORE_INIT_MS } from '../src/host/session.ts';
import type { MemoryStore } from '../src/store/memory.ts';
import { SyncEngine } from '../src/sync/engine.ts';
import {
  BACKOFF_BASE_MS,
  BACKOFF_CAP_MS,
  backoffDelay,
  KEEPALIVE_BUDGET_BYTES,
  PUSH_SPACING_MS,
} from '../src/sync/numbers.ts';
import { Deferred, FakeLocks, FakeServer, fail, G, heldStore, lost, P, quiet, save } from './sync-support.ts';

const T0 = Date.parse('2026-12-14T00:00:00.000Z');
const engines: SyncEngine[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.stop();
  vi.useRealTimers();
});

/** Runs due timers and the promises they start. */
async function flush(): Promise<void> {
  for (let i = 0; i < 30; i++) await vi.advanceTimersByTimeAsync(0);
}

async function tick(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

interface Setup {
  store?: MemoryStore;
  server?: FakeServer;
  locks?: FakeLocks;
  random?: () => number;
}

function setup(options: Setup = {}) {
  const store = options.store ?? heldStore();
  const server = options.server ?? new FakeServer();
  const state: { online: boolean; gameVersion: string | undefined } = { online: true, gameVersion: '1.0.0' };
  const errors: unknown[] = [];
  const engine = new SyncEngine({
    store,
    api: server,
    locks: options.locks,
    online: () => state.online,
    gameVersion: () => state.gameVersion,
    random: options.random ?? (() => 0.999),
    log: { ...quiet, error: (...args: unknown[]) => errors.push(args) },
  });
  engines.push(engine);
  /** A new page on the same device: the old engine stops, a new one starts on the same store. */
  const reload = () => {
    engine.stop();
    return setup({ ...options, store, server });
  };
  return { store, server, engine, state, errors, reload };
}

const bodies = (server: FakeServer) => server.pushes.map((push) => JSON.parse(push.body) as unknown);
const record = (store: MemoryStore, gameId = G) => store.record(P, gameId);

describe('rule 3: the engine syncs only a profile the device holds on the server', () => {
  it('pushes nothing before it is started, and only that profile once it is', async () => {
    const { store, server, engine } = setup();
    await save(store, { taps: 1 });
    await save(store, { taps: 5 }, G, 'another-local-profile');
    await tick(60_000);
    expect(server.pushes).toEqual([]);
    engine.start(P);
    await flush();
    expect(server.pushes.map((push) => push.profileId)).toEqual([P]);
  });
});

describe('rule 4: one push at a time, coalesced, and spaced 20 s', () => {
  it('pushes the first save at once, then only the latest save, 20 s after the previous start', async () => {
    const { store, server, engine } = setup();
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    expect(bodies(server)).toEqual([{ baseRevision: null, data: { taps: 1 } }]);
    expect(await record(store)).toMatchObject({ base: 1, unpushed: 0, pushedAt: T0 });

    await save(store, { taps: 2 });
    await save(store, { taps: 3 });
    await tick(PUSH_SPACING_MS - 1);
    expect(server.pushes).toHaveLength(1);
    await tick(1);
    expect(server.pushes[1]?.body).toBe(pushBody(1, { taps: 3 }));
    expect(await record(store)).toMatchObject({ base: 2, unpushed: 0, version: 3, pushedAt: T0 + PUSH_SPACING_MS });
  });

  it('keeps one push in flight: saves made meanwhile wait for its answer', async () => {
    const { store, server, engine } = setup();
    const answer = new Deferred<Awaited<ReturnType<FakeServer['pushSave']>>>();
    server.script.push.push(() => answer.promise);
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await save(store, { taps: 2 });
    await tick(5 * PUSH_SPACING_MS);
    expect(server.pushes).toHaveLength(1);
    answer.resolve({ ok: true, status: 200, body: { revision: 1, updatedAt: 'x' } });
    await flush();
    // The spacing has long passed: the newer save goes once the answer is in.
    expect(bodies(server)[1]).toEqual({ baseRevision: 1, data: { taps: 2 } });
  });

  it('runs each push under tohe-push:<profileId>:<gameId>, and every request under tohe-sync shared', async () => {
    const locks = new FakeLocks();
    const { store, engine } = setup({ locks });
    engine.start(P);
    await flush();
    await save(store, { taps: 1 });
    await flush();
    expect(locks.taken).toEqual(['tohe-sync:shared', `tohe-push:${P}:${G}:exclusive`, 'tohe-sync:shared']);
  });

  it('keeps the spacing across a reload (pushedAt)', async () => {
    const { store, server, engine, reload } = setup();
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await tick(5_000);
    await save(store, { taps: 2 });
    const next = reload();
    next.engine.start(P);
    await tick(PUSH_SPACING_MS - 5_000 - 1);
    expect(server.pushes).toHaveLength(1);
    await tick(1);
    expect(server.pushes).toHaveLength(2);
  });

  it('counts the re-push after a 409 (rule 8) and the retry after a lost answer (rule 11) in the spacing', async () => {
    const { store, server, engine } = setup();
    server.put(4, { taps: 40 });
    server.script.list.push(async () => lost());
    // A save that descends from revision 2.
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 9 },
      base: 2,
      unpushed: 1,
      version: 3,
      bytes: 9,
      updatedAt: T0,
    });
    server.script.push.push(
      () => fail(409, 'conflict', { error: 'conflict', revision: 4, updatedAt: 'x' }),
      async () => lost(),
    );
    engine.start(P);
    await flush();
    expect(server.pushes).toHaveLength(1);
    await tick(PUSH_SPACING_MS - 1);
    expect(server.pushes).toHaveLength(1);
    await tick(1);
    // The re-push on the 409's revision, which is lost.
    expect(bodies(server)[1]).toEqual({ baseRevision: 4, data: { taps: 9 } });
    await tick(PUSH_SPACING_MS - 1);
    expect(server.pushes).toHaveLength(2);
    await tick(1);
    expect(server.pushes[2]?.body).toBe(server.pushes[1]?.body);
    expect(await record(store)).toMatchObject({ base: 5, unpushed: 0 });
  });
});

describe('rule 5: flush when the page hides', () => {
  it('visibilitychange to hidden: the waiting save goes at once with keepalive; the next push waits a full 20 s', async () => {
    const { store, server, engine } = setup();
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await tick(1_000);
    await save(store, { taps: 2 });
    await flush();
    expect(server.pushes).toHaveLength(1);
    engine.onHidden();
    await flush();
    expect(server.pushes[1]).toMatchObject({ keepalive: true, body: pushBody(1, { taps: 2 }) });
    expect(await record(store)).toMatchObject({ base: 2, unpushed: 0, pushedAt: T0 + 1_000 });

    await save(store, { taps: 3 });
    await tick(PUSH_SPACING_MS - 1);
    expect(server.pushes).toHaveLength(2);
    await tick(1);
    expect(server.pushes[2]).toMatchObject({ keepalive: false, body: pushBody(2, { taps: 3 }) });
  });

  it('pagehide right after visibilitychange does not send the version the hidden flush is sending', async () => {
    const { store, server, engine } = setup();
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await tick(1_000);
    await save(store, { taps: 2 });
    await flush();
    engine.onHidden();
    engine.onPageHide();
    await flush();
    expect(server.pushes.map((push) => push.keepalive)).toEqual([false, true]);
  });

  it('pagehide: sends from memory with keepalive, skips a version in flight, and writes pushedAt', async () => {
    const { store, server, engine } = setup();
    const answer = new Deferred<Awaited<ReturnType<FakeServer['pushSave']>>>();
    server.script.push.push(() => answer.promise);
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    expect(server.pushes).toHaveLength(1);
    // Version 1 is in flight: pagehide does not send it again.
    engine.onPageHide();
    await flush();
    expect(server.pushes).toHaveLength(1);
    answer.resolve({ ok: true, status: 200, body: { revision: 1, updatedAt: 'x' } });
    await flush();

    await tick(2_000);
    await save(store, { taps: 2 });
    await flush();
    engine.onPageHide();
    await flush();
    expect(server.pushes[1]).toMatchObject({ keepalive: true, body: pushBody(1, { taps: 2 }) });
    expect((await record(store))?.pushedAt).toBe(T0 + 2_000);
  });

  it('flushes only what fits in 64 KiB with every keepalive body in flight; the rest waits for the next start', async () => {
    const { store, server, engine } = setup();
    server.known.add('big');
    engine.start(P);
    await save(store, { n: 0 });
    await save(store, { n: 0 }, 'big');
    await flush();
    expect(server.pushes).toHaveLength(2);
    await tick(1_000);
    const held = new Deferred<Awaited<ReturnType<FakeServer['pushSave']>>>();
    server.script.push.push(() => held.promise);
    await save(store, { s: 'a'.repeat(40 * 1024) }, 'big');
    await save(store, { s: 'b'.repeat(30 * 1024) });
    await flush();

    engine.onHidden();
    await flush();
    // `big` comes first in memory: its 40 KiB are in flight, and hello's 30 KiB would pass 64 KiB.
    expect(server.pushes.slice(2).map((push) => [push.gameId, push.keepalive])).toEqual([['big', true]]);
    expect(engine.keepaliveInFlight).toBeGreaterThan(40 * 1024);
    expect(engine.keepaliveInFlight + 30 * 1024).toBeGreaterThan(KEEPALIVE_BUDGET_BYTES);
    engine.onPageHide();
    await flush();
    expect(server.pushes).toHaveLength(3);

    held.resolve({ ok: true, status: 200, body: { revision: 2, updatedAt: 'x' } });
    await flush();
    expect(engine.keepaliveInFlight).toBe(0);
    // hello waits for its spacing, without keepalive.
    await tick(PUSH_SPACING_MS);
    expect(server.pushes[3]).toMatchObject({ gameId: G, keepalive: false });
  });
});

describe('rule 6: pull before play, waiting at most 2.5 s', () => {
  it('pulls the game before init', async () => {
    const { store, server, engine } = setup();
    server.put(3, { taps: 30 });
    server.script.list.push(async () => lost());
    engine.start(P);
    await engine.beforeInit(G);
    expect(await record(store)).toMatchObject({ data: { taps: 30 }, base: 3, unpushed: 0, version: 1 });
  });

  it('pushes an unpushed record with a null base first, so rule 8 resolves before init', async () => {
    const { store, server, engine } = setup();
    server.put(12, { taps: 120 });
    server.script.list.push(async () => lost());
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 1 },
      base: null,
      unpushed: 1,
      version: 1,
      bytes: 9,
      updatedAt: T0,
    });
    const done = engine.beforeInit(G);
    engine.start(P);
    await done;
    expect(await record(store)).toMatchObject({ data: { taps: 120 }, base: 12, unpushed: 0, version: 2 });
    expect(await store.setAsideSaves(P, G)).toMatchObject([{ data: { taps: 1 }, reason: 'conflict' }]);
  });

  it('stops waiting at 2.5 s when the API hangs, and the late answer still lands', async () => {
    const { store, server, engine } = setup();
    server.script.list.push(async () => lost());
    const got = new Deferred<Awaited<ReturnType<FakeServer['getSave']>>>();
    server.script.get.push(() => got.promise);
    engine.start(P);
    await flush();
    let settled = false;
    void engine.beforeInit(G).then(() => {
      settled = true;
    });
    await tick(PULL_BEFORE_INIT_MS - 1);
    expect(settled).toBe(false);
    await tick(1);
    expect(settled).toBe(true);
    got.resolve({
      ok: true,
      status: 200,
      body: { gameId: G, revision: 7, updatedAt: 'x', bytes: 1, data: { taps: 7 } },
    });
    await flush();
    expect(await record(store)).toMatchObject({ data: { taps: 7 }, base: 7 });
  });

  it.each([
    ['the time the server gives', '2026-10-01T08:00:00.000Z', Date.parse('2026-10-01T08:00:00.000Z')],
    ["the device's time when the server is ahead", '2027-01-01T00:00:00.000Z', T0],
    ["the device's time when the answer has none", 'x', T0],
  ])('a pulled save keeps %s, which orders the shelf', async (_, updatedAt, kept) => {
    const { store, server, engine } = setup();
    server.script.get.push(async () => ({
      ok: true,
      status: 200,
      body: { gameId: G, revision: 7, updatedAt, bytes: 1, data: { taps: 7 } },
    }));
    engine.start(P);
    await flush();
    await engine.beforeInit(G);
    expect(await record(store)).toMatchObject({ data: { taps: 7 }, updatedAt: kept });
  });

  it('stops waiting at 2.5 s when a push before play hangs, and the late push still lands', async () => {
    const { store, server, engine } = setup();
    server.script.list.push(async () => lost());
    const answer = new Deferred<Awaited<ReturnType<FakeServer['pushSave']>>>();
    server.script.push.push(() => answer.promise);
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 1 },
      base: null,
      unpushed: 1,
      version: 1,
      bytes: 9,
      updatedAt: T0,
    });
    engine.start(P);
    let settled = false;
    void engine.beforeInit(G).then(() => {
      settled = true;
    });
    await tick(PULL_BEFORE_INIT_MS);
    expect(settled).toBe(true);
    answer.resolve({ ok: true, status: 200, body: { revision: 1, updatedAt: 'x' } });
    await flush();
    expect(await record(store)).toMatchObject({ base: 1, unpushed: 0 });
    expect(server.pushes).toHaveLength(1);
  });

  it('is skipped at once when offline', async () => {
    const { server, engine, state } = setup();
    engine.start(P);
    await flush();
    state.online = false;
    const calls = server.calls.length;
    await engine.beforeInit(G);
    expect(server.calls.length).toBe(calls);
  });
});

describe("rule 7: on 200, base moves and only the pushed version's mark clears", () => {
  it('keeps a save made during the push unpushed, on top of the new base', async () => {
    const { store, server, engine } = setup();
    const answer = new Deferred<Awaited<ReturnType<FakeServer['pushSave']>>>();
    server.script.push.push(() => answer.promise);
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await save(store, { taps: 2 });
    answer.resolve({ ok: true, status: 200, body: { revision: 1, updatedAt: 'x' } });
    await flush();
    expect(await record(store)).toMatchObject({ data: { taps: 2 }, base: 1, unpushed: 1, version: 2 });
    expect((await record(store))?.inFlight).toBeUndefined();
    await tick(PUSH_SPACING_MS);
    expect(bodies(server)[1]).toEqual({ baseRevision: 1, data: { taps: 2 } });
  });
});

describe('rule 8: on 409, the record’s base decides', () => {
  it('a number base: the 409’s revision becomes the base, and the save is pushed again on it', async () => {
    const { store, server, engine } = setup();
    server.put(7, { taps: 70 });
    server.script.list.push(async () => lost());
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 3 },
      base: 2,
      unpushed: 1,
      version: 4,
      bytes: 9,
      updatedAt: T0,
    });
    engine.start(P);
    await flush();
    expect(await record(store)).toMatchObject({ base: 7, unpushed: 1, version: 4 });
    await tick(PUSH_SPACING_MS);
    expect(bodies(server)[1]).toEqual({ baseRevision: 7, data: { taps: 3 } });
    expect(server.save()).toEqual({ revision: 8, data: { taps: 3 } });
  });

  it('revision null with a number base: push again with a null base, keeping the record’s base', async () => {
    const { store, server, engine } = setup();
    server.script.list.push(async () => lost());
    server.script.push.push(
      () => fail(409, 'conflict', { error: 'conflict', revision: null, updatedAt: null }),
      () => fail(409, 'conflict', { error: 'conflict', revision: null, updatedAt: null }),
    );
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 3 },
      base: 5,
      unpushed: 1,
      version: 2,
      bytes: 9,
      updatedAt: T0,
    });
    engine.start(P);
    await flush();
    expect(await record(store)).toMatchObject({ base: 5, unpushed: 1 });
    await tick(PUSH_SPACING_MS);
    // A further 409 still falls under this case, never the next: the base stays a number, the data stays.
    expect(bodies(server)[1]).toEqual({ baseRevision: null, data: { taps: 3 } });
    expect(await record(store)).toMatchObject({ base: 5, unpushed: 1, data: { taps: 3 } });
    expect(await store.setAsideSaves(P, G)).toEqual([]);
    await tick(PUSH_SPACING_MS);
    expect(bodies(server)[2]).toEqual({ baseRevision: null, data: { taps: 3 } });
    expect(server.save()).toEqual({ revision: 1, data: { taps: 3 } });
    expect(await record(store)).toMatchObject({ base: 1, unpushed: 0 });
  });

  it('a null base: the server’s save becomes the record and the local one is set aside (conflict)', async () => {
    const { store, server, engine } = setup();
    server.put(12, { taps: 120 });
    server.script.list.push(async () => lost());
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 1 },
      base: null,
      unpushed: 1,
      version: 1,
      bytes: 9,
      updatedAt: T0,
    });
    engine.start(P);
    await flush();
    expect(await record(store)).toMatchObject({ data: { taps: 120 }, base: 12, unpushed: 0, version: 2 });
    expect(await store.setAsideSaves(P, G)).toMatchObject([{ data: { taps: 1 }, reason: 'conflict' }]);
    expect(server.calls).toEqual(['list', 'push', 'get']);
  });

  it('a null base and a GET that answers 404: push again with a null base', async () => {
    const { store, server, engine } = setup();
    server.script.list.push(async () => lost());
    server.script.push.push(() => fail(409, 'conflict', { error: 'conflict', revision: 3, updatedAt: 'x' }));
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 1 },
      base: null,
      unpushed: 1,
      version: 1,
      bytes: 9,
      updatedAt: T0,
    });
    engine.start(P);
    await flush();
    expect(server.calls).toEqual(['list', 'push', 'get']);
    expect(await record(store)).toMatchObject({ data: { taps: 1 }, base: null, unpushed: 1 });
    await tick(PUSH_SPACING_MS);
    expect(bodies(server)[1]).toEqual({ baseRevision: null, data: { taps: 1 } });
    expect(await record(store)).toMatchObject({ base: 1, unpushed: 0 });
  });
});

describe('rule 9: pull', () => {
  it('fetches each game whose revision is above the base, and skips the others', async () => {
    const { store, server, engine } = setup();
    server.known.add('other');
    server.put(3, { taps: 30 });
    server.put(2, { n: 2 }, 'other');
    store.putRecord({
      profileId: P,
      gameId: 'other',
      data: { n: 2 },
      base: 2,
      unpushed: 0,
      version: 5,
      bytes: 7,
      updatedAt: T0,
    });
    engine.start(P);
    await flush();
    expect(server.calls).toEqual(['list', 'get']);
    expect(await record(store)).toMatchObject({ data: { taps: 30 }, base: 3, version: 1, unpushed: 0 });
    expect(await record(store, 'other')).toMatchObject({ version: 5 });
  });

  it('never overwrites a record that became unpushed while the save was fetched', async () => {
    const { store, server, engine } = setup();
    server.put(3, { taps: 30 });
    const got = new Deferred<Awaited<ReturnType<FakeServer['getSave']>>>();
    server.script.get.push(() => got.promise);
    // Spaced, so the save made below is not pushed yet.
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 1 },
      base: 1,
      unpushed: 0,
      version: 1,
      bytes: 9,
      updatedAt: T0,
      pushedAt: T0,
    });
    engine.start(P);
    await flush();
    await save(store, { taps: 2 });
    got.resolve({
      ok: true,
      status: 200,
      body: { gameId: G, revision: 3, updatedAt: 'x', bytes: 1, data: { taps: 30 } },
    });
    await flush();
    expect(await record(store)).toMatchObject({ data: { taps: 2 }, base: 1, unpushed: 1, version: 2 });
  });

  it('pulls again when the page is visible and when the network returns', async () => {
    const { server, engine } = setup();
    engine.start(P);
    await flush();
    engine.onVisible();
    await flush();
    engine.onOnline();
    await flush();
    expect(server.calls.filter((call) => call === 'list')).toHaveLength(3);
  });
});

describe('rule 11: retry calmly, the same body first', () => {
  it('retries an unanswered push with the same body before a newer save, and its 200 applies rule 7', async () => {
    const { store, server, engine } = setup();
    server.script.push.push(async () => lost());
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    const first = server.pushes[0]?.body;
    expect(await record(store)).toMatchObject({ inFlight: { body: first, version: 1 } });
    await save(store, { taps: 2 });
    await tick(PUSH_SPACING_MS);
    expect(server.pushes[1]?.body).toBe(first);
    expect(await record(store)).toMatchObject({ base: 1, unpushed: 1, version: 2 });
    await tick(PUSH_SPACING_MS);
    expect(bodies(server)[2]).toEqual({ baseRevision: 1, data: { taps: 2 } });
  });

  it('after a reload, retries the stored body first', async () => {
    const { store, server, engine, reload } = setup();
    server.script.push.push(async () => fail(503, 'unavailable'));
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    const first = server.pushes[0]?.body;
    await save(store, { taps: 2 });
    const next = reload();
    next.engine.start(P);
    await tick(PUSH_SPACING_MS);
    expect(server.pushes[1]?.body).toBe(first);
    expect(await record(store)).toMatchObject({ base: 1, unpushed: 1, version: 2 });
  });

  it('backs off exponentially with jitter, capped at 5 minutes, and never sooner than the spacing', async () => {
    expect(backoffDelay(1, () => 0.999)).toBe(Math.floor(0.999 * BACKOFF_BASE_MS));
    expect(backoffDelay(3, () => 0.5)).toBe(2_000);
    expect(backoffDelay(30, () => 0.999)).toBe(Math.floor(0.999 * BACKOFF_CAP_MS));
    expect(backoffDelay(4, () => 0)).toBe(0);

    const { store, server, engine } = setup();
    for (let i = 0; i < 7; i++) server.script.push.push(async () => fail(502, 'http_502'));
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    const starts = [Date.now()];
    for (let i = 0; i < 6; i++) {
      const count = server.pushes.length;
      while (server.pushes.length === count) await tick(100);
      starts.push(Date.now());
    }
    const gaps = starts.slice(1).map((at, i) => at - (starts[i] as number));
    // 20 s while the back-off is shorter; then the back-off: 0.999 × 32 s.
    expect(gaps.slice(0, 5).every((gap) => gap >= PUSH_SPACING_MS && gap < PUSH_SPACING_MS + 200)).toBe(true);
    expect(gaps[5]).toBeGreaterThanOrEqual(Math.floor(0.999 * 32_000));
  });

  it('waits at least Retry-After on 429', async () => {
    const { store, server, engine } = setup();
    server.script.push.push(async () => fail(429, 'try_later', { error: 'try_later', retryAfter: 120 }, 120));
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await tick(120_000 - 1);
    expect(server.pushes).toHaveLength(1);
    await tick(1);
    expect(server.pushes[1]?.body).toBe(server.pushes[0]?.body);
  });

  it('waits for online while offline, and an online event ends a back-off at once, but not the spacing', async () => {
    const { store, server, engine, state } = setup();
    state.online = false;
    engine.start(P);
    await save(store, { taps: 1 });
    await tick(60_000);
    expect(server.pushes).toHaveLength(0);
    state.online = true;
    engine.onOnline();
    await flush();
    expect(server.pushes).toHaveLength(1);

    // A long back-off, then online: the retry goes when the spacing allows, not when the back-off would.
    for (let i = 0; i < 9; i++) server.script.push.push(async () => fail(500, 'internal'));
    await save(store, { taps: 2 });
    for (let i = 0; i < 9; i++) {
      const count = server.pushes.length;
      while (server.pushes.length === count) await tick(1_000);
    }
    const count = server.pushes.length;
    await tick(PUSH_SPACING_MS);
    expect(server.pushes.length).toBe(count);
    engine.onOnline();
    await flush();
    expect(server.pushes.length).toBe(count + 1);
  });

  it('logs a 403 once, then backs off at the cap', async () => {
    const { store, server, engine, errors } = setup();
    server.script.push.push(
      async () => fail(403, 'forbidden'),
      async () => fail(403, 'forbidden'),
    );
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await tick(BACKOFF_CAP_MS - 1);
    expect(server.pushes).toHaveLength(1);
    await tick(1);
    expect(server.pushes).toHaveLength(2);
    expect(errors).toHaveLength(1);
  });
});

describe('rule 12: on 400 or 413, the save stays local until the game saves something new', () => {
  for (const status of [400, 413]) {
    it(`does not push a refused save again (${status}), and pushes the next one`, async () => {
      const { store, server, engine } = setup();
      server.script.push.push(async () => fail(status, status === 400 ? 'invalid_save' : 'too_large'));
      engine.start(P);
      await save(store, { taps: 1 });
      await flush();
      expect(await record(store)).toMatchObject({ unpushed: 1, refusedVersion: 1, data: { taps: 1 } });
      expect((await record(store))?.inFlight).toBeUndefined();
      await tick(10 * PUSH_SPACING_MS);
      expect(server.pushes).toHaveLength(1);
      await save(store, { taps: 2 });
      await tick(PUSH_SPACING_MS);
      expect(bodies(server)[1]).toEqual({ baseRevision: null, data: { taps: 2 } });
    });
  }
});

describe('rule 13: on 404, stop pushing and ask which profile the device holds', () => {
  it('a profile still held: the game is unknown; one push again at the next start, not before', async () => {
    const { store, server, engine, reload } = setup();
    server.known.delete(G);
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    expect(server.calls).toEqual(['list', 'push', 'me']);
    expect(await record(store)).toMatchObject({ unpushed: 1, notFoundVersion: '1.0.0', data: { taps: 1 } });
    await save(store, { taps: 2 });
    await tick(10 * PUSH_SPACING_MS);
    expect(server.pushes).toHaveLength(1);

    const next = reload();
    next.engine.start(P);
    await flush();
    expect(server.pushes).toHaveLength(2);
    await save(store, { taps: 3 });
    await tick(10 * PUSH_SPACING_MS);
    expect(server.pushes).toHaveLength(2);
  });

  it('a profile still held: one push again when the hub frames another version of the game', async () => {
    const { store, server, engine, state } = setup();
    server.known.delete(G);
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    state.gameVersion = '1.1.0';
    server.known.add(G);
    await save(store, { taps: 2 });
    await tick(PUSH_SPACING_MS);
    expect(server.pushes).toHaveLength(2);
    expect(await record(store)).toMatchObject({ unpushed: 0, base: 1 });
    expect((await record(store))?.notFoundVersion).toBeUndefined();
  });

  it('a profile no longer held: its unpushed saves are set aside (switched-profile) and the device holds none', async () => {
    const { store, server, engine } = setup();
    server.known.add('other');
    store.putRecord({
      profileId: P,
      gameId: 'other',
      data: { n: 1 },
      base: 1,
      unpushed: 0,
      version: 1,
      bytes: 7,
      updatedAt: T0,
    });
    engine.start(P);
    await flush();
    server.held = undefined;
    await save(store, { taps: 1 });
    await flush();
    expect(server.calls.slice(-2)).toEqual(['push', 'me']);
    expect(store.current).toBeUndefined();
    expect([...store.records.values()]).toEqual([]);
    expect(await store.setAsideSaves(P, G)).toMatchObject([{ data: { taps: 1 }, reason: 'switched-profile' }]);
    expect(await store.setAsideSaves(P, 'other')).toEqual([]);
    expect(engine.profile).toBeUndefined();
  });

  it('a 404 on the list of saves asks too', async () => {
    const { store, server, engine } = setup();
    server.held = undefined;
    store.putRecord({
      profileId: P,
      gameId: G,
      data: { taps: 4 },
      base: 2,
      unpushed: 1,
      version: 3,
      bytes: 9,
      updatedAt: T0,
      pushedAt: T0,
    });
    engine.start(P);
    await flush();
    expect(server.calls).toEqual(['list', 'me']);
    expect(store.current).toBeUndefined();
    expect(await store.setAsideSaves(P, G)).toMatchObject([{ data: { taps: 4 }, reason: 'switched-profile' }]);
  });
});

describe('review round 2', () => {
  it('M2: while a redemption holds tohe-sync exclusive, the engine sends nothing; then nothing for a profile left', async () => {
    const locks = new FakeLocks();
    const { store, server, engine } = setup({ locks });
    engine.start(P);
    await flush();
    const redemption = new Deferred<void>();
    void locks.request('tohe-sync', { mode: 'exclusive' }, () => redemption.promise);
    await flush();
    const calls = server.calls.length;
    await save(store, { taps: 1 });
    engine.onVisible();
    await tick(60_000);
    expect(server.calls.length).toBe(calls);
    // The redemption put another profile on the device before it let go.
    store.setProfile({ id: 'other-profile', username: 'lan', server: 'created' });
    redemption.resolve();
    await flush();
    expect(server.calls.length).toBe(calls);
    expect(server.pushes).toEqual([]);
  });

  it('M2: the requests queued behind a redemption go once it ends, when the device still holds the profile', async () => {
    const locks = new FakeLocks();
    const { store, server, engine } = setup({ locks });
    engine.start(P);
    await flush();
    const redemption = new Deferred<void>();
    void locks.request('tohe-sync', { mode: 'exclusive' }, () => redemption.promise);
    await flush();
    await save(store, { taps: 1 });
    await flush();
    expect(server.pushes).toEqual([]);
    redemption.resolve();
    await flush();
    expect(bodies(server)).toEqual([{ baseRevision: null, data: { taps: 1 } }]);
  });

  it('L1: a game this hub build does not frame meets a 404 once, then waits for the next start', async () => {
    const { store, server, engine, state } = setup();
    server.known.delete(G);
    state.gameVersion = undefined;
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    expect(await record(store)).toMatchObject({ notFoundVersion: '' });
    await tick(10 * PUSH_SPACING_MS);
    expect(server.pushes).toHaveLength(1);
    expect(server.calls.filter((call) => call === 'me')).toHaveLength(1);
  });

  it('L2: opening a game cold sends one list and one fetch, not two fetches', async () => {
    const { store, server, engine } = setup();
    server.put(3, { taps: 30 });
    engine.start(P);
    await engine.beforeInit(G);
    await flush();
    expect(server.calls).toEqual(['list', 'get']);
    expect(await record(store)).toMatchObject({ data: { taps: 30 }, base: 3 });
  });

  it('L2: the pull before play waits for a pass already running, and fetches nothing the list does not name', async () => {
    const { server, engine } = setup();
    const list = new Deferred<Awaited<ReturnType<FakeServer['listSaves']>>>();
    server.script.list.push(() => list.promise);
    engine.start(P);
    const ready = engine.beforeInit(G);
    await flush();
    list.resolve({ ok: true, status: 200, body: { saves: [] } });
    await ready;
    await flush();
    expect(server.calls).toEqual(['list']);
  });

  it("L4: a 429's Retry-After holds every game of the profile", async () => {
    const { store, server, engine } = setup();
    server.known.add('other');
    server.script.push.push(async () => fail(429, 'try_later', { error: 'try_later', retryAfter: 120 }, 120));
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await save(store, { n: 1 }, 'other');
    await tick(120_000 - 1);
    expect(server.pushes.map((push) => push.gameId)).toEqual([G]);
    await tick(1);
    expect(server.pushes.map((push) => push.gameId).sort()).toEqual([G, G, 'other'].sort());
  });

  it("L4: an online event does not end a 403's wait", async () => {
    const { store, server, engine } = setup();
    server.script.push.push(async () => fail(403, 'forbidden'));
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await tick(PUSH_SPACING_MS);
    engine.onOnline();
    await flush();
    expect(server.pushes).toHaveLength(1);
    await tick(BACKOFF_CAP_MS);
    expect(server.pushes).toHaveLength(2);
  });

  it('L5: pagehide sends nothing for a game whose push is running under its lock', async () => {
    const { store, server, engine } = setup();
    const answer = new Deferred<Awaited<ReturnType<FakeServer['pushSave']>>>();
    server.script.push.push(() => answer.promise);
    engine.start(P);
    await save(store, { taps: 1 });
    await flush();
    await save(store, { taps: 2 });
    await flush();
    engine.onPageHide();
    await flush();
    expect(server.pushes).toHaveLength(1);
    answer.resolve({ ok: true, status: 200, body: { revision: 1, updatedAt: 'x' } });
    await flush();
  });
});
