import { HANDSHAKE_TIMEOUT_MS } from '@toheplay/contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, PULL_BEFORE_INIT_MS, type SessionEvent } from '../src/host/session.ts';
import type { GameSettings } from '../src/host/settings.ts';
import type { HubGame } from '../src/hub-game.ts';
import { MemoryStore } from '../src/store/memory.ts';
import { eventually, FakeFrame, game, hello, inexactSent, settle } from './support.ts';

const PROFILE = '0b6a5c1e-1111-4222-8333-444455556666';
const sessions: GameSession[] = [];

function setup(
  options: { beforeInit?: () => Promise<void>; hidden?: boolean; game?: HubGame; settings?: GameSettings } = {},
) {
  let settings: GameSettings = options.settings ?? { theme: 'light', muted: false };
  const store = new MemoryStore();
  store.setProfile({ id: PROFILE, username: null, server: 'local' });
  const frame = new FakeFrame();
  const events: SessionEvent['type'][] = [];
  let hidden = options.hidden ?? false;
  const session = new GameSession({
    game: options.game ?? game,
    profileId: PROFILE,
    store,
    frame,
    beforeInit: options.beforeInit ?? (async () => {}),
    hidden: () => hidden,
    settings: () => settings,
    onEvent: (event) => events.push(event.type),
    seed: () => 7,
  });
  sessions.push(session);
  return {
    store,
    frame,
    events,
    session,
    setHidden(value: boolean) {
      hidden = value;
      session.setHidden(value);
    },
    setSettings(value: GameSettings) {
      settings = value;
      session.setSettings(value);
    },
  };
}

/** A session past the handshake. */
async function ready(options: Parameters<typeof setup>[0] = {}) {
  const s = setup(options);
  s.session.start();
  s.frame.fromWindow(hello);
  await eventually(() => s.frame.port !== undefined);
  s.frame.send({ tohe: true, type: 'ready' });
  await eventually(() => s.events.includes('ready'));
  return s;
}

const save = (requestId: string, data: unknown) => ({ tohe: true, type: 'save', requestId, data });

afterEach(async () => {
  vi.useRealTimers();
  for (const session of sessions.splice(0)) await session.end();
  expect(inexactSent.splice(0)).toEqual([]);
});

describe('the handshake', () => {
  it('answers the first valid hello with init and a port, carrying the record and its version', async () => {
    const s = setup();
    s.store.putRecord({
      profileId: PROFILE,
      gameId: 'hello',
      data: { taps: 4 },
      base: 12,
      unpushed: 0,
      version: 3,
      bytes: 10,
      updatedAt: 0,
    });
    s.session.start();
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.init !== undefined);
    expect(s.frame.init).toEqual({
      tohe: true,
      type: 'init',
      protocol: 1,
      seed: 7,
      save: { taps: 4 },
      locale: 'en',
      muted: false,
      theme: 'light',
    });
    expect(s.session.expectedVersion).toBe(3);
  });

  it('sends init with save null and expects version 0 when there is no record', async () => {
    const s = setup();
    s.session.start();
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.init !== undefined);
    expect(s.frame.init?.save).toBeNull();
    expect(s.session.expectedVersion).toBe(0);
  });

  it.each([
    ['another id', { ...hello, id: 'other' }],
    ['another version', { ...hello, version: '9.9.9' }],
    ['another protocol', { ...hello, protocol: 2 }],
    ['no marker', { ...hello, tohe: undefined }],
    ['a save', save('1', { a: 1 })],
  ])('ignores a hello with %s', async (_, message) => {
    const s = setup();
    s.session.start();
    s.frame.fromWindow(message);
    await settle();
    expect(s.frame.init).toBeUndefined();
  });

  it('answers only the first hello, and ignores every later window message', async () => {
    const s = setup();
    s.session.start();
    s.frame.fromWindow(hello);
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.init !== undefined);
    const port = s.frame.port;
    s.frame.fromWindow(hello);
    s.frame.fromWindow({ tohe: true, type: 'ready' });
    await settle();
    expect(s.frame.port).toBe(port);
    expect(s.events).toEqual([]);
  });

  it(`waits for beforeInit, but at most ${PULL_BEFORE_INIT_MS} ms`, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = setup({ beforeInit: () => new Promise(() => {}) });
    s.session.start();
    s.frame.fromWindow(hello);
    await vi.advanceTimersByTimeAsync(PULL_BEFORE_INIT_MS - 1);
    await settle();
    expect(s.frame.init).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await eventually(() => s.frame.init !== undefined);
  });

  it('sends init as soon as beforeInit settles, even when it fails', async () => {
    let finish: () => void = () => {};
    const s = setup({ beforeInit: () => new Promise((_, reject) => (finish = () => reject(new Error('offline')))) });
    s.session.start();
    s.frame.fromWindow(hello);
    await settle();
    expect(s.frame.init).toBeUndefined();
    finish();
    await eventually(() => s.frame.init !== undefined);
  });

  it(`gives up when ready has not arrived ${HANDSHAKE_TIMEOUT_MS} ms after the frame was created`, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = setup();
    s.session.start();
    s.frame.fromWindow(hello);
    await vi.advanceTimersByTimeAsync(HANDSHAKE_TIMEOUT_MS - 1);
    expect(s.events).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.events).toEqual(['handshake-timeout']);
  });

  it('stops the handshake clock on ready', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = await ready();
    await vi.advanceTimersByTimeAsync(HANDSHAKE_TIMEOUT_MS * 2);
    expect(s.events).toEqual(['ready']);
  });

  it('reports a game that navigated its own frame', () => {
    const s = setup();
    s.session.start();
    s.frame.navigate();
    expect(s.events).toEqual(['navigated']);
  });
});

describe('saves (rules 1 and 2)', () => {
  it('writes a save, answers ok, raises the version, keeps base and marks the record unpushed', async () => {
    const s = await ready();
    s.frame.send(save('1', { taps: 1 }));
    await eventually(() => s.frame.received.length === 1);
    expect(s.frame.received).toEqual([{ tohe: true, type: 'saved', requestId: '1', ok: true }]);
    expect(await s.store.record(PROFILE, 'hello')).toMatchObject({
      data: { taps: 1 },
      base: null,
      unpushed: 1,
      version: 1,
      bytes: 10,
    });
    expect(s.session.expectedVersion).toBe(1);
  });

  it('refuses a save over the budget with too-large, and one that is not JSON with invalid', async () => {
    const s = await ready();
    s.frame.send(save('1', { text: 'x'.repeat(200) }));
    s.frame.send({ tohe: true, type: 'save', requestId: '2' });
    await eventually(() => s.frame.received.length === 2);
    expect(s.frame.received).toEqual([
      { tohe: true, type: 'saved', requestId: '1', ok: false, error: 'too-large' },
      { tohe: true, type: 'saved', requestId: '2', ok: false, error: 'invalid' },
    ]);
    expect(await s.store.record(PROFILE, 'hello')).toBeUndefined();
  });

  it('refuses a save with not-declared when the manifest does not declare save, even one over the budget', async () => {
    const s = await ready({ game: { ...game, capabilities: [] } });
    s.frame.send(save('1', { taps: 1 }));
    s.frame.send(save('2', { text: 'x'.repeat(200) }));
    await eventually(() => s.frame.received.length === 2);
    expect(s.frame.received).toEqual([
      { tohe: true, type: 'saved', requestId: '1', ok: false, error: 'not-declared' },
      { tohe: true, type: 'saved', requestId: '2', ok: false, error: 'not-declared' },
    ]);
  });

  it('ignores a save before ready, and a save on the window', async () => {
    const s = setup();
    s.session.start();
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.port !== undefined);
    s.frame.send(save('1', { taps: 1 }));
    await settle();
    s.frame.send({ tohe: true, type: 'ready' });
    await eventually(() => s.events.includes('ready'));
    s.frame.fromWindow(save('2', { taps: 2 }));
    await settle();
    expect(s.frame.received).toEqual([]);
    expect(await s.store.record(PROFILE, 'hello')).toBeUndefined();
  });

  it('answers storage-failed when the write fails, and rolls the expected version back', async () => {
    const s = await ready();
    s.store.failWrites = true;
    s.frame.send(save('1', { taps: 1 }));
    await eventually(() => s.frame.received.length === 1);
    expect(s.frame.received[0]).toEqual({
      tohe: true,
      type: 'saved',
      requestId: '1',
      ok: false,
      error: 'storage-failed',
    });
    expect(s.session.expectedVersion).toBe(0);
    s.store.failWrites = false;
    s.frame.send(save('2', { taps: 2 }));
    await eventually(() => s.frame.received.length === 2);
    expect(s.frame.received[1]).toMatchObject({ requestId: '2', ok: true });
    expect(await s.store.record(PROFILE, 'hello')).toMatchObject({ data: { taps: 2 }, version: 1 });
    expect(s.events).toEqual(['ready']);
  });

  it('writes one save at a time and coalesces a flood, answering every save ok', async () => {
    const s = await ready();
    const write = s.store.writeSave.bind(s.store);
    // A write as slow as a real disk's, so the saves arrive while one is in flight.
    const writes = vi.spyOn(s.store, 'writeSave').mockImplementation(async (input) => {
      await settle(20);
      return write(input);
    });
    for (let i = 1; i <= 20; i++) s.frame.send(save(String(i), { taps: i }));
    await eventually(() => s.frame.received.length === 20);
    expect(s.frame.received.every((m) => m.ok === true)).toBe(true);
    expect(writes.mock.calls.length).toBeLessThan(20);
    expect(await s.store.record(PROFILE, 'hello')).toMatchObject({ data: { taps: 20 } });
    expect(s.events).toEqual(['ready']);
  });

  it("never takes the session's own write for a change underneath", async () => {
    const s = await ready();
    for (let i = 1; i <= 3; i++) {
      s.frame.send(save(String(i), { taps: i }));
      await eventually(() => s.frame.received.length === i);
    }
    await settle();
    expect(s.events).toEqual(['ready']);
    expect(s.session.expectedVersion).toBe(3);
  });
});

describe('a stale session (rules 2 and 10, H12)', () => {
  const pulled = (version: number) => ({
    profileId: PROFILE,
    gameId: 'hello',
    data: { taps: 100 },
    base: 5,
    unpushed: 0 as const,
    version,
    bytes: 12,
    updatedAt: 0,
  });

  it('asks for a restart once when the record moves above the version it expects', async () => {
    const s = await ready();
    s.store.putRecord(pulled(1));
    await eventually(() => s.events.includes('restart'));
    s.store.putRecord(pulled(2));
    await settle();
    expect(s.events).toEqual(['ready', 'restart']);
  });

  it('sets a later save aside, answers it ok, and leaves the record as it is', async () => {
    const s = await ready();
    s.store.putRecord(pulled(1));
    await eventually(() => s.events.includes('restart'));
    s.frame.send(save('1', { taps: 2 }));
    await eventually(() => s.frame.received.length === 1);
    expect(s.frame.received[0]).toEqual({ tohe: true, type: 'saved', requestId: '1', ok: true });
    expect(await s.store.record(PROFILE, 'hello')).toEqual(pulled(1));
    expect(await s.store.setAsideSaves(PROFILE, 'hello')).toMatchObject([
      { data: { taps: 2 }, reason: 'stale-session' },
    ]);
    expect(s.events).toEqual(['ready', 'restart']);
  });

  it('asks for a restart when a save it makes finds the record replaced', async () => {
    const s = await ready();
    const watch = vi.spyOn(s.store, 'watch');
    expect(watch).not.toHaveBeenCalled();
    // The record changes between the watcher's look and the write: rule 2 alone catches it.
    s.store.records.set(`${PROFILE}\u0000hello`, pulled(1));
    s.frame.send(save('1', { taps: 2 }));
    await eventually(() => s.frame.received.length === 1);
    expect(s.frame.received[0]).toMatchObject({ ok: true });
    expect(s.events).toEqual(['ready', 'restart']);
  });

  it('asks for a restart when the record disappears', async () => {
    const s = await ready();
    s.frame.send(save('1', { taps: 1 }));
    await eventually(() => s.frame.received.length === 1);
    s.store.deleteRecord(PROFILE, 'hello');
    await eventually(() => s.events.includes('restart'));
  });

  it("asks for a restart when the device's profile changes or is removed", async () => {
    const changed = await ready();
    changed.store.setProfile({ id: crypto.randomUUID(), username: 'an', server: 'created' });
    await eventually(() => changed.events.includes('restart'));
    const removed = await ready();
    removed.store.setProfile(undefined);
    await eventually(() => removed.events.includes('restart'));
  });

  it('keeps the newest 3 saves set aside', async () => {
    const s = await ready();
    s.store.putRecord(pulled(1));
    for (let i = 1; i <= 5; i++) {
      s.frame.send(save(String(i), { n: i }));
      await eventually(() => s.frame.received.length === i);
    }
    const kept = await s.store.setAsideSaves(PROFILE, 'hello');
    expect(kept.map((k) => k.data)).toEqual([{ n: 3 }, { n: 4 }, { n: 5 }]);
  });
});

describe('pause and resume (H13)', () => {
  it('sends pause when the page hides and resume when it shows, never two pauses in a row', async () => {
    const s = await ready();
    s.setHidden(true);
    s.setHidden(true);
    s.setHidden(false);
    s.setHidden(false);
    s.setHidden(true);
    await eventually(() => s.frame.received.length === 3);
    await settle();
    expect(s.frame.types()).toEqual(['pause', 'resume', 'pause']);
  });

  it('sends nothing before ready, and pause right after ready when the page is hidden', async () => {
    const s = setup({ hidden: true });
    s.session.start();
    s.session.setHidden(true);
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.port !== undefined);
    await settle();
    expect(s.frame.received).toEqual([]);
    s.frame.send({ tohe: true, type: 'ready' });
    await eventually(() => s.frame.received.length === 1);
    expect(s.frame.types()).toEqual(['pause']);
  });
});

describe('settings (ADR-0013)', () => {
  it('puts the theme and muted in init, then sends settings only when one changes after ready', async () => {
    const s = await ready({ settings: { theme: 'dark', muted: true } });
    expect(s.frame.init).toMatchObject({ theme: 'dark', muted: true });
    s.setSettings({ theme: 'dark', muted: true });
    s.setSettings({ theme: 'light', muted: true });
    s.setSettings({ theme: 'light', muted: false });
    await eventually(() => s.frame.received.length === 2);
    await settle();
    expect(s.frame.received).toEqual([
      { tohe: true, type: 'settings', theme: 'light', muted: true },
      { tohe: true, type: 'settings', theme: 'light', muted: false },
    ]);
  });

  it('holds a change made between init and ready, and sends it right after ready', async () => {
    const s = setup();
    s.session.start();
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.port !== undefined);
    s.setSettings({ theme: 'dark', muted: false });
    await settle();
    expect(s.frame.received).toEqual([]);
    s.frame.send({ tohe: true, type: 'ready' });
    await eventually(() => s.frame.received.length === 1);
    expect(s.frame.received[0]).toEqual({ tohe: true, type: 'settings', theme: 'dark', muted: false });
  });
});

describe('the end of a session', () => {
  it('removes the frame, stops listening, and waits for the saves it accepted', async () => {
    const s = await ready();
    s.frame.send(save('1', { taps: 1 }));
    await eventually(() => s.store.records.size === 1 || s.frame.received.length === 1);
    await s.session.end();
    expect(s.frame.removed).toBe(true);
    expect(s.frame.listening()).toBe(0);
    expect(await s.store.record(PROFILE, 'hello')).toMatchObject({ data: { taps: 1 } });
    const stored = await s.store.record(PROFILE, 'hello');
    if (stored) s.store.putRecord({ ...stored, version: 9 });
    await settle();
    expect(s.events).toEqual(['ready']);
  });
});

describe("the session's own writes, in the orders a browser may report them (H11, H12)", () => {
  it('does not restart when the watcher sees its write before the write resolves (Dexie 4 optimistic updates)', async () => {
    const s = await ready();
    s.store.emitOnWrite = true;
    s.frame.send(save('1', { step: 1 }));
    await eventually(() => s.frame.received.length === 1);
    await settle();
    expect(s.frame.received[0]).toMatchObject({ requestId: '1', ok: true });
    expect(await s.store.record(PROFILE, 'hello')).toMatchObject({ data: { step: 1 }, version: 1 });
    expect(s.events).toEqual(['ready']);
  });

  it('does not take a late "no record" from before its first write for the record disappearing', async () => {
    const s = setup();
    let watcher: (state: { recordVersion: number | undefined; profileId: string | undefined }) => void = () => {};
    // A watcher whose first report is still on its way when the session writes.
    s.store.watch = (_profile, _game, listener) => {
      watcher = listener;
      return () => {};
    };
    s.session.start();
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.port !== undefined);
    s.frame.send({ tohe: true, type: 'ready' });
    await eventually(() => s.events.includes('ready'));
    s.frame.send(save('1', { step: 1 }));
    await eventually(() => s.frame.received.length === 1);
    watcher({ recordVersion: undefined, profileId: PROFILE });
    watcher({ recordVersion: 1, profileId: PROFILE });
    await settle();
    expect(s.events).toEqual(['ready']);
    // Once seen, a record that goes away is a change underneath.
    watcher({ recordVersion: undefined, profileId: PROFILE });
    expect(s.events).toEqual(['ready', 'restart']);
  });
});

describe('a game that holds the whole screen (ADR-0018)', () => {
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };

  it('hears the insets in init and in settings, and a game without them never does', async () => {
    const whole = await ready({ settings: { theme: 'light', muted: false, insets } });
    expect(whole.frame.init?.insets).toEqual(insets);
    whole.setSettings({ theme: 'light', muted: false, insets: { ...insets } });
    whole.setSettings({ theme: 'light', muted: false, insets: { ...insets, top: 0 } });
    await eventually(() => whole.frame.received.length > 0);
    await settle();
    expect(whole.frame.received).toEqual([
      { tohe: true, type: 'settings', theme: 'light', muted: false, insets: { ...insets, top: 0 } },
    ]);
    const bar = await ready();
    expect(bar.frame.init).not.toHaveProperty('insets');
  });

  it('is not heard leaving or switching the sound before ready', async () => {
    const s = setup();
    s.session.start();
    s.frame.fromWindow(hello);
    await eventually(() => s.frame.port !== undefined);
    s.frame.send({ tohe: true, type: 'leave' });
    s.frame.send({ tohe: true, type: 'sound', muted: true });
    s.frame.send({ tohe: true, type: 'ready' });
    await eventually(() => s.events.length > 0);
    expect(s.events).toEqual(['ready']);
    expect(s.session.askBack()).toBe(true);
    await s.session.end();
    expect(s.session.askBack()).toBe(false);
  });
});
