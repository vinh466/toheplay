import { BACK_TIMEOUT_MS } from '@toheplay/contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEAVE_WAIT_MS, MAX_RESTARTS, NOTICE_MS, PlayController, RESTART_WINDOW_MS } from '../src/host/controller.ts';
import type { LockManagerLike } from '../src/host/lock.ts';
import type { GameSettings, SettingsSource } from '../src/host/settings.ts';
import { MemoryStore } from '../src/store/memory.ts';
import type { SaveRecord } from '../src/store/types.ts';
import { eventually, FakeFrame, game, hello, inexactSent, settle } from './support.ts';

const controllers: PlayController[] = [];

class FakeVisibility {
  private value = false;
  private readonly listeners = new Set<() => void>();
  hidden = () => this.value;
  onChange = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  set(hidden: boolean) {
    this.value = hidden;
    for (const listener of [...this.listeners]) listener();
  }
}

function setup(
  options: { store?: MemoryStore; locks?: LockManagerLike; now?: () => number; settings?: SettingsSource } = {},
) {
  const store = options.store ?? new MemoryStore();
  const frames: FakeFrame[] = [];
  const visibility = new FakeVisibility();
  let shelf = 0;
  const controller = new PlayController({
    onLeave: () => {
      shelf += 1;
    },
    game,
    store,
    createFrame: () => {
      const frame = new FakeFrame();
      frames.push(frame);
      return frame;
    },
    locks: options.locks,
    visibility,
    online: () => true,
    beforeInit: async () => {},
    ...(options.now ? { now: options.now } : {}),
    ...(options.settings ? { settings: options.settings } : {}),
  });
  controllers.push(controller);
  const last = () => frames.at(-1) as FakeFrame;
  /** Plays the handshake of the newest frame. */
  const handshake = async () => {
    await eventually(() => frames.length > 0 && !last().removed);
    const frame = last();
    frame.fromWindow(hello);
    await eventually(() => frame.port !== undefined);
    frame.send({ tohe: true, type: 'ready' });
    await eventually(() => controller.currentSession?.isReady === true);
    return frame;
  };
  return { store, frames, visibility, controller, last, handshake, shelf: () => shelf };
}

async function profileId(store: MemoryStore) {
  return (await store.ensureProfile()).id;
}

function pulled(profile: string, version: number, data: unknown = { taps: 100 }): SaveRecord {
  return {
    profileId: profile,
    gameId: 'hello',
    data: data as never,
    base: 9,
    unpushed: 0,
    version,
    bytes: 12,
    updatedAt: 0,
  };
}

afterEach(async () => {
  vi.useRealTimers();
  for (const controller of controllers.splice(0)) controller.dispose();
  await settle();
  expect(inexactSent.splice(0)).toEqual([]);
});

describe('settings (ADR-0013)', () => {
  it("sends the source's settings in init and each change to the running game, and stops on dispose", async () => {
    let value: GameSettings = { theme: 'dark', muted: false };
    const listeners = new Set<() => void>();
    const source: SettingsSource = {
      current: () => value,
      onChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setMuted: (muted) => change({ ...value, muted }),
      locale: () => 'en',
      setLocale: () => {},
    };
    const change = (next: GameSettings) => {
      value = next;
      for (const listener of [...listeners]) listener();
    };
    const s = setup({ settings: source });
    void s.controller.start();
    const frame = await s.handshake();
    expect(frame.init).toMatchObject({ theme: 'dark', muted: false });
    change({ theme: 'dark', muted: true });
    await eventually(() => frame.received.length === 1);
    expect(frame.received[0]).toEqual({ tohe: true, type: 'settings', theme: 'dark', muted: true });
    // The game's own switch (ADR-0018): kept by the source, and told back to the game that follows it.
    frame.send({ tohe: true, type: 'sound', muted: false });
    await eventually(() => frame.received.length === 2);
    expect(value).toEqual({ theme: 'dark', muted: false });
    expect(frame.received[1]).toEqual({ tohe: true, type: 'settings', theme: 'dark', muted: false });
    s.controller.dispose();
    expect(listeners.size).toBe(0);
  });
});

describe('the language (ADR-0023)', () => {
  it('opens the game again in the language chosen in it, without counting a restart or saying one', async () => {
    let locale: 'vi' | 'en' = 'en';
    const settings: SettingsSource = {
      current: () => ({ theme: 'light', muted: false }),
      onChange: () => () => {},
      setMuted: () => {},
      locale: () => locale,
      setLocale: (next) => {
        locale = next;
      },
    };
    const s = setup({ settings });
    void s.controller.start();
    const first = await s.handshake();
    expect(first.init).toMatchObject({ locale: 'en' });
    first.send({ tohe: true, type: 'language', locale: 'en' });
    first.send({ tohe: true, type: 'language', locale: 'vi' });
    await eventually(() => s.frames.length === 2);
    const second = await s.handshake();
    expect(second.init).toMatchObject({ locale: 'vi' });
    expect(s.controller.restartCount).toBe(0);
    expect(s.controller.getView()).toMatchObject({ kind: 'playing', restarted: false });
    s.controller.dispose();
  });
});

describe('an invite from inside the game (ADR-0024)', () => {
  const invite = { tohe: true, type: 'invite' };
  const types = (frame: { received: unknown[] }) => frame.received.map((message) => (message as { type: string }).type);

  it('pauses the game under the sheet, and "back" closes the sheet, not the game', async () => {
    const s = setup();
    void s.controller.start();
    const frame = await s.handshake();
    frame.send(invite);
    frame.send(invite);
    await eventually(() => frame.received.length === 1);
    expect(types(frame)).toEqual(['pause']);
    expect(s.controller.getView()).toMatchObject({ inviting: true });
    s.controller.back();
    await eventually(() => frame.received.length === 2);
    expect(types(frame)).toEqual(['pause', 'resume']);
    expect(s.controller.getView()).toMatchObject({ kind: 'playing', inviting: false });
    s.controller.dispose();
  });

  it('keeps the game paused when the page comes back with the sheet open, and lets a restart wait for it', async () => {
    const s = setup();
    void s.controller.start();
    const frame = await s.handshake();
    frame.send(invite);
    await eventually(() => frame.received.length === 1);
    s.visibility.set(true);
    s.visibility.set(false);
    s.store.putRecord(pulled(await profileId(s.store), 1));
    await settle();
    expect(types(frame)).toEqual(['pause']);
    expect(s.frames.length).toBe(1);
    s.controller.closeInvite();
    await eventually(() => s.frames.length === 2);
    await s.handshake();
    expect(s.controller.getView()).toMatchObject({ kind: 'playing', restarted: true, inviting: false });
    s.controller.dispose();
  });
});

describe('the restart (rule 10, H6)', () => {
  it('restarts the game in a new frame whose init carries the record, and counts it once', async () => {
    const s = setup();
    void s.controller.start();
    const first = await s.handshake();
    const profile = await profileId(s.store);
    s.store.putRecord(pulled(profile, 1));
    await eventually(() => s.frames.length === 2);
    expect(first.removed).toBe(true);
    const second = await s.handshake();
    expect(second.init?.save).toEqual({ taps: 100 });
    expect(s.controller.restartCount).toBe(1);
    expect(s.controller.getView()).toEqual({
      kind: 'playing',
      ready: true,
      restarted: true,
      silent: false,
      inviting: false,
    });
  });

  it(`clears the restarted notice after ${NOTICE_MS} ms (look §5)`, async () => {
    // Only the timers the controller sets: the test's own waits run on setImmediate.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = setup();
    void s.controller.start();
    await s.handshake();
    s.store.putRecord(pulled(await profileId(s.store), 1));
    await eventually(() => s.frames.length === 2);
    await s.handshake();
    expect(s.controller.getView()).toEqual({
      kind: 'playing',
      ready: true,
      restarted: true,
      silent: false,
      inviting: false,
    });
    vi.advanceTimersByTime(NOTICE_MS - 1);
    expect(s.controller.getView()).toMatchObject({ restarted: true });
    vi.advanceTimersByTime(1);
    expect(s.controller.getView()).toEqual({
      kind: 'playing',
      ready: true,
      restarted: false,
      silent: false,
      inviting: false,
    });
  });

  it('ends a session once when both the watcher and a set-aside save ask for a restart', async () => {
    const s = setup();
    void s.controller.start();
    const first = await s.handshake();
    const profile = await profileId(s.store);
    s.visibility.set(true);
    s.store.putRecord(pulled(profile, 1));
    first.send({ tohe: true, type: 'save', requestId: '1', data: { taps: 2 } });
    await eventually(() => first.received.some((m) => m.type === 'saved'));
    await settle();
    expect(s.frames).toHaveLength(1);
    s.visibility.set(false);
    await eventually(() => s.frames.length === 2);
    await settle();
    expect(s.frames).toHaveLength(2);
    expect(s.controller.restartCount).toBe(1);
  });

  it('never restarts while the page is hidden, and restarts once when it is visible again', async () => {
    const s = setup();
    void s.controller.start();
    const first = await s.handshake();
    const profile = await profileId(s.store);
    s.visibility.set(true);
    await eventually(() => first.types().includes('pause'));
    s.store.putRecord(pulled(profile, 1));
    await settle();
    s.store.putRecord(pulled(profile, 2));
    await settle();
    expect(s.frames).toHaveLength(1);
    expect(first.removed).toBe(false);
    s.visibility.set(false);
    await eventually(() => s.frames.length === 2);
    expect(first.types()).toEqual(['pause']);
    const second = await s.handshake();
    expect(second.init?.save).toEqual({ taps: 100 });
    expect(s.controller.restartCount).toBe(1);
  });

  it(`shows the error view on restart ${MAX_RESTARTS + 1} within a minute`, async () => {
    let now = 0;
    const s = setup({ now: () => now });
    void s.controller.start();
    await s.handshake();
    const profile = await profileId(s.store);
    for (let i = 1; i <= MAX_RESTARTS; i++) {
      now += 1_000;
      s.store.putRecord(pulled(profile, i));
      await eventually(() => s.frames.length === i + 1);
      await s.handshake();
    }
    now += 1_000;
    s.store.putRecord(pulled(profile, MAX_RESTARTS + 1));
    await eventually(() => s.controller.getView().kind === 'failed');
    expect(s.frames).toHaveLength(MAX_RESTARTS + 1);
    expect(s.last().removed).toBe(true);
  });

  it('forgets restarts older than a minute', async () => {
    let now = 0;
    const s = setup({ now: () => now });
    void s.controller.start();
    await s.handshake();
    const profile = await profileId(s.store);
    for (let i = 1; i <= MAX_RESTARTS + 2; i++) {
      now += RESTART_WINDOW_MS;
      s.store.putRecord(pulled(profile, i));
      await eventually(() => s.frames.length === i + 1);
      await s.handshake();
    }
    expect(s.controller.getView().kind).toBe('playing');
  });

  it('restarts under the new profile when the device takes another one', async () => {
    const s = setup();
    void s.controller.start();
    await s.handshake();
    const other = crypto.randomUUID();
    s.store.setProfile({ id: other, username: 'an', server: 'created' });
    s.store.putRecord(pulled(other, 4, { taps: 44 }));
    await eventually(() => s.frames.length === 2);
    const second = await s.handshake();
    expect(second.init?.save).toEqual({ taps: 44 });
  });
});

describe('the end of a session', () => {
  it('shows stopped when the game navigates its frame, and starts again on retry', async () => {
    const s = setup();
    void s.controller.start();
    const first = await s.handshake();
    first.navigate();
    expect(s.controller.getView()).toEqual({ kind: 'stopped' });
    expect(first.removed).toBe(true);
    s.controller.retry();
    await eventually(() => s.frames.length === 2);
    await s.handshake();
    expect(s.controller.getView()).toMatchObject({ kind: 'playing', ready: true });
  });

  it('removes the frame when the player leaves', async () => {
    const s = setup();
    void s.controller.start();
    const first = await s.handshake();
    s.controller.dispose();
    expect(first.removed).toBe(true);
  });

  it('releases the lock only once the saves of the ended session are stored', async () => {
    const store = new MemoryStore();
    const one = setup({ store, locks: navigator.locks });
    void one.controller.start();
    const frame = await one.handshake();
    const write = store.writeSave.bind(store);
    let finish: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    store.writeSave = async (input) => {
      await held;
      return write(input);
    };
    frame.send({ tohe: true, type: 'save', requestId: '1', data: { taps: 1 } });
    await settle();
    one.controller.dispose();
    const two = setup({ store, locks: navigator.locks });
    void two.controller.start();
    await eventually(() => two.controller.getView().kind === 'other-tab');
    await settle();
    expect(two.frames).toHaveLength(0);
    finish();
    const second = await two.handshake();
    expect(second.init?.save).toEqual({ taps: 1 });
  });
});

describe('one session per profile and game (H7)', () => {
  it('waits while another tab holds the lock, and starts by itself once it is free', async () => {
    const store = new MemoryStore();
    const one = setup({ store, locks: navigator.locks });
    void one.controller.start();
    await one.handshake();
    const two = setup({ store, locks: navigator.locks });
    void two.controller.start();
    await eventually(() => two.controller.getView().kind === 'other-tab');
    await settle();
    expect(two.frames).toHaveLength(0);
    one.controller.dispose();
    await two.handshake();
    expect(two.frames).toHaveLength(1);
  });

  it('drops its place in the queue when the player leaves', async () => {
    const store = new MemoryStore();
    const one = setup({ store, locks: navigator.locks });
    void one.controller.start();
    await one.handshake();
    const two = setup({ store, locks: navigator.locks });
    void two.controller.start();
    await eventually(() => two.controller.getView().kind === 'other-tab');
    two.controller.dispose();
    one.controller.dispose();
    const three = setup({ store, locks: navigator.locks });
    void three.controller.start();
    await three.handshake();
    expect(two.frames).toHaveLength(0);
  });
});

describe('leaving, and "back" (ADR-0018)', () => {
  const running = async () => {
    const s = setup();
    void s.controller.start();
    const frame = await s.handshake();
    const answer = (stay: boolean) =>
      frame.send({ tohe: true, type: 'backed', requestId: frame.received.at(-1)?.requestId, stay });
    /** Goes back, and waits until the game has been asked. */
    const back = async () => {
      const asked = frame.types().filter((type) => type === 'back').length;
      s.controller.back();
      await eventually(() => frame.types().filter((type) => type === 'back').length === asked + 1);
    };
    return { ...s, frame, answer, back };
  };
  const silent = (s: Awaited<ReturnType<typeof running>>) => {
    const view = s.controller.getView();
    return view.kind === 'playing' && view.silent;
  };

  it('shows the shelf once the save sent before "leave" is stored', async () => {
    const s = await running();
    const stored: boolean[] = [];
    const write = s.store.writeSave.bind(s.store);
    const gate = Promise.withResolvers<void>();
    s.store.writeSave = async (request) => {
      await gate.promise;
      stored.push(s.shelf() === 0);
      return write(request);
    };
    s.frame.send({ tohe: true, type: 'save', requestId: '1', data: { taps: 5 } });
    s.frame.send({ tohe: true, type: 'leave' });
    s.frame.send({ tohe: true, type: 'leave' });
    await settle();
    expect(s.shelf()).toBe(0);
    gate.resolve();
    await eventually(() => s.shelf() > 0);
    await settle();
    expect(s.shelf()).toBe(1);
    expect(stored).toEqual([true]);
    expect(await s.store.record(await profileId(s.store), 'hello')).toMatchObject({ data: { taps: 5 } });
  });

  it('does not hold the player when the storage hangs', async () => {
    const s = await running();
    s.store.writeSave = () => new Promise(() => {});
    s.frame.send({ tohe: true, type: 'save', requestId: '1', data: { taps: 5 } });
    await settle();
    vi.useFakeTimers();
    s.controller.back();
    await vi.advanceTimersByTimeAsync(BACK_TIMEOUT_MS);
    s.controller.back();
    await vi.advanceTimersByTimeAsync(LEAVE_WAIT_MS - 1);
    expect(s.shelf()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.shelf()).toBe(1);
    vi.useRealTimers();
    // Let the test end: this session's save never settles.
    s.controller.dispose();
  });

  it('stays when the game used "back", and leaves when it did not', async () => {
    const s = await running();
    await s.back();
    s.answer(true);
    await settle();
    expect(s.shelf()).toBe(0);
    expect(silent(s)).toBe(false);
    await s.back();
    s.answer(false);
    await eventually(() => s.shelf() === 1);
  });

  it('asks once while the answer is on its way', async () => {
    const s = await running();
    await s.back();
    s.controller.back();
    await settle();
    expect(s.frame.types().filter((type) => type === 'back')).toHaveLength(1);
    expect(s.shelf()).toBe(0);
  });

  it('shows its bar over a game that does not answer within a second; the next "back" leaves', async () => {
    const s = await running();
    vi.useFakeTimers();
    s.controller.back();
    await vi.advanceTimersByTimeAsync(BACK_TIMEOUT_MS - 1);
    expect(silent(s)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(silent(s)).toBe(true);
    expect(s.shelf()).toBe(0);
    s.controller.back();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.shelf()).toBe(1);
  });

  it('takes the bar away when the game answers late, and hears no answer to another question', async () => {
    const s = await running();
    vi.useFakeTimers();
    s.controller.back();
    await vi.advanceTimersByTimeAsync(BACK_TIMEOUT_MS);
    vi.useRealTimers();
    await eventually(() => s.frame.types().includes('back'));
    s.frame.send({ tohe: true, type: 'backed', requestId: 'other', stay: true });
    await settle();
    expect(silent(s)).toBe(true);
    s.answer(true);
    await eventually(() => !silent(s));
    expect(s.shelf()).toBe(0);
  });

  it('leaves without asking while the hub itself speaks: opening, stopped, or held the wrong way', async () => {
    const opening = setup();
    void opening.controller.start();
    await eventually(() => opening.frames.length === 1);
    opening.controller.back();
    await eventually(() => opening.shelf() === 1);

    const stopped = await running();
    stopped.frame.navigate();
    expect(stopped.controller.getView().kind).toBe('stopped');
    stopped.controller.back();
    await eventually(() => stopped.shelf() === 1);

    const turned = await running();
    turned.visibility.set(true);
    turned.controller.back();
    await eventually(() => turned.shelf() === 1);
    expect(turned.frame.types()).not.toContain('back');
  });
});
