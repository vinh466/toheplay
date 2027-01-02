import { exactGameMessageSchema, type GameMessage, MAX_SAVE_BYTES, SAVE_TIMEOUT_MS } from '@toheplay/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, GameSdkError, HELLO_INTERVAL_MS, type Port } from '../src/index.ts';

/** Every hub of the current test; afterEach checks that the SDK sent each of them only exact messages. */
const hubs: FakeHub[] = [];

/** A message the fake hub uses to know the other side has handled everything sent before it. */
const FLUSH = '__flush__';

/**
 * A fake hub. Before `init` it is the game's window (`Port`); `sendInit` transfers the game's end of a real
 * `MessageChannel`, as the hub does, and every later message goes over that channel. Messages are cloned, as
 * `postMessage` does.
 */
class FakeHub implements Port {
  readonly received: { via: 'window' | 'port'; message: GameMessage }[] = [];
  readonly inexact: unknown[] = [];
  readonly channel = new MessageChannel();
  private readonly listeners = new Set<(data: unknown, ports: readonly MessagePort[]) => void>();
  private readonly flushed = new Map<string, () => void>();
  private flushes = 0;

  constructor() {
    hubs.push(this);
    // The hub's end of the channel.
    this.channel.port1.addEventListener('message', (event: MessageEvent) => {
      if (this.isFlush(event.data)) return;
      this.record('port', event.data as GameMessage);
    });
    this.channel.port1.start();
    // The test's own ear on the game's end, only to see flushes from the hub; the SDK adds its own listener.
    this.channel.port2.addEventListener('message', (event: MessageEvent) => this.isFlush(event.data));
  }

  private isFlush(data: unknown): boolean {
    if (typeof data !== 'object' || data === null || !(FLUSH in data)) return false;
    this.flushed.get(String((data as Record<string, unknown>)[FLUSH]))?.();
    return true;
  }

  private record(via: 'window' | 'port', message: GameMessage): void {
    if (!exactGameMessageSchema(MAX_SAVE_BYTES).safeParse(message).success) this.inexact.push(message);
    this.received.push({ via, message });
  }

  post(message: GameMessage): void {
    this.record('window', structuredClone(message));
  }

  onMessage(listener: (data: unknown, ports: readonly MessagePort[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A message to the game's window, with the ports it transfers. */
  sendWindow(data: unknown, ports: readonly MessagePort[] = []): void {
    for (const listener of [...this.listeners]) listener(structuredClone(data), ports);
  }

  /** `init` to the game's window, transferring the game's end of the channel. */
  sendInit(data: unknown = init): void {
    this.channel.port2.start();
    this.sendWindow(data, [this.channel.port2]);
  }

  /** A message over the channel; resolves once the game has handled it. */
  async send(data: unknown): Promise<void> {
    this.channel.port1.postMessage(data);
    await this.settle();
  }

  /** Resolves once every message sent so far, both ways, has been handled. */
  async settle(): Promise<void> {
    for (const [from, to] of [
      [this.channel.port1, 'game'],
      [this.channel.port2, 'hub'],
    ] as const) {
      const id = `${to}-${++this.flushes}`;
      await new Promise<void>((resolve) => {
        this.flushed.set(id, resolve);
        from.postMessage({ [FLUSH]: id });
      });
      this.flushed.delete(id);
    }
  }

  types(): string[] {
    return this.received.map(({ message }) => message.type);
  }

  /** How many listeners the SDK keeps on the window. */
  listening(): number {
    return this.listeners.size;
  }

  close(): void {
    this.channel.port1.close();
    this.channel.port2.close();
  }
}

const manifest = {
  id: 'hello',
  version: '1.0.0',
  protocol: 1 as const,
  entry: 'index.html',
  title: { vi: 'Xin chào', en: 'Hello' },
  capabilities: ['save' as const],
  budgets: { saveBytes: 100 },
};

const init = {
  tohe: true,
  type: 'init',
  protocol: 1,
  seed: 1234,
  save: { taps: 3 },
  locale: 'vi',
  muted: true,
  theme: 'light',
};

async function connected(hub = new FakeHub(), m: typeof manifest | Omit<typeof manifest, 'budgets'> = manifest) {
  const session = connect({ manifest: m, port: hub });
  hub.sendInit();
  const result = { hub, session: await session };
  await hub.settle();
  return result;
}

/** Whether `promise` has settled by the time every message so far has been handled. */
async function settled(hub: FakeHub, promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  promise.then(
    () => {
      done = true;
    },
    () => {
      done = true;
    },
  );
  await hub.settle();
  return done;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const hub of hubs.splice(0)) {
    hub.close();
    expect(hub.inexact).toEqual([]);
  }
});

describe('the handshake', () => {
  it('sends hello, takes init with a port, answers ready on the port and holds what init carried', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    expect(hub.received).toEqual([
      { via: 'window', message: { tohe: true, type: 'hello', protocol: 1, id: 'hello', version: '1.0.0' } },
    ]);
    hub.sendInit();
    const session = await pending;
    await hub.settle();
    expect(hub.received.map(({ via, message }) => `${via}:${message.type}`)).toEqual(['window:hello', 'port:ready']);
    expect(session).toMatchObject({ seed: 1234, lastSave: { taps: 3 }, locale: 'vi', muted: true });
  });

  it('stops listening on the window once init arrives', async () => {
    const { hub } = await connected();
    expect(hub.listening()).toBe(0);
  });

  it('ignores an init that carries no port, keeps sending hello and times out', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    const outcome = expect(pending).rejects.toMatchObject({ code: 'handshake-timeout' });
    hub.sendWindow(init);
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 2);
    expect(hub.types()).toEqual(['hello', 'hello', 'hello']);
    await vi.advanceTimersByTimeAsync(10_000);
    await outcome;
    expect(hub.listening()).toBe(0);
  });

  it('retries hello until init arrives, then stops', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(hub.types()).toEqual(['hello', 'hello', 'hello', 'hello', 'hello']);
    hub.sendInit();
    await pending;
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    await hub.settle();
    expect(hub.types()).toEqual(['hello', 'hello', 'hello', 'hello', 'hello', 'ready']);
  });

  it('ignores messages that do not parse while it waits', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    const port = [hub.channel.port2];
    hub.sendWindow({ ...init, protocol: 2 }, port);
    hub.sendWindow({ ...init, seed: -1 }, port);
    hub.sendWindow({ ...init, type: 'start' }, port);
    hub.sendWindow({ tohe: true, type: 'pause' }, port);
    hub.sendWindow('init', port);
    expect(hub.types()).toEqual(['hello']);
    hub.sendInit({ ...init, save: null });
    expect((await pending).lastSave).toBeNull();
  });

  it('fails after 10 s without init, and stops sending hello and listening', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    const outcome = expect(pending).rejects.toMatchObject({ name: 'GameSdkError', code: 'handshake-timeout' });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(hub.listening()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
    const sent = hub.received.length;
    expect(sent).toBe(1 + Math.floor(9_999 / HELLO_INTERVAL_MS));
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(hub.received).toHaveLength(sent);
    expect(hub.listening()).toBe(0);
  });

  it('takes an init with fields from a newer hub, and drops them', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    hub.sendInit({ ...init, theme: 'dark', telemetry: { level: 1 } });
    const session = await pending;
    await hub.settle();
    expect(session).toMatchObject({ seed: 1234, lastSave: { taps: 3 }, locale: 'vi', muted: true, theme: 'dark' });
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it.each([
    [true, 'dark'],
    [false, 'light'],
  ] as const)(
    'takes an init without a theme, from an older hub, and follows the device (dark: %s)',
    async (dark, theme) => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: dark && query === '(prefers-color-scheme: dark)' }));
      const hub = new FakeHub();
      const pending = connect({ manifest, port: hub });
      const { theme: _, ...old } = init;
      hub.sendInit(old);
      expect((await pending).theme).toBe(theme);
    },
  );

  it('completes when the window answers hello synchronously', async () => {
    const listeners: ((data: unknown, ports: readonly MessagePort[]) => void)[] = [];
    const sent: string[] = [];
    const channel = new MessageChannel();
    const onPort = new Promise((resolve) => {
      channel.port1.addEventListener('message', (event: MessageEvent) => resolve(event.data), { once: true });
    });
    channel.port1.start();
    const port: Port = {
      post: (message) => {
        sent.push(message.type);
        if (message.type === 'hello') for (const listener of listeners) listener(init, [channel.port2]);
      },
      onMessage: (listener) => {
        listeners.push(listener);
        return () => {};
      },
    };
    await expect(connect({ manifest, port })).resolves.toMatchObject({ seed: 1234 });
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(await onPort).toEqual({ tohe: true, type: 'ready' });
    expect(sent).toEqual(['hello']);
    channel.port1.close();
  });

  it('fails and stops retrying when posting hello throws', async () => {
    let posts = 0;
    let listening = 0;
    const port: Port = {
      post: () => {
        posts += 1;
        throw new Error('detached');
      },
      onMessage: () => {
        listening += 1;
        return () => {
          listening -= 1;
        };
      },
    };
    await expect(connect({ manifest, port })).rejects.toThrow('detached');
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(posts).toBe(1);
    expect(listening).toBe(0);
  });

  it('answers only the first init, on the window or on the port', async () => {
    const { hub } = await connected();
    hub.sendInit();
    await hub.send(init);
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('refuses a manifest that does not parse', async () => {
    await expect(connect({ manifest: { ...manifest, protocol: 2 as 1 }, port: new FakeHub() })).rejects.toMatchObject({
      code: 'invalid',
    });
  });
});

describe('after init, only the port', () => {
  it('ignores pause, resume and saved that arrive on the window', async () => {
    const { hub, session } = await connected();
    const calls: string[] = [];
    session.onPause(() => calls.push('pause'));
    session.onResume(() => calls.push('resume'));
    const saving = session.save({ taps: 1 });
    hub.sendWindow({ tohe: true, type: 'pause' });
    hub.sendWindow({ tohe: true, type: 'resume' });
    hub.sendWindow({ tohe: true, type: 'saved', requestId: '1', ok: true });
    expect(await settled(hub, saving)).toBe(false);
    expect(calls).toEqual([]);
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await expect(saving).resolves.toBeUndefined();
  });

  it('sends ready and every save on the port, and nothing more on the window', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 1 });
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await saving;
    expect(hub.received.map(({ via, message }) => `${via}:${message.type}`)).toEqual([
      'window:hello',
      'port:ready',
      'port:save',
    ]);
  });
});

describe('pause and resume', () => {
  it('delivers pause and resume to every listener until it stops', async () => {
    const { hub, session } = await connected();
    const calls: string[] = [];
    const stopPause = session.onPause(() => calls.push('pause'));
    session.onPause(() => calls.push('pause 2'));
    session.onResume(() => calls.push('resume'));
    await hub.send({ tohe: true, type: 'pause' });
    await hub.send({ tohe: true, type: 'resume' });
    stopPause();
    await hub.send({ tohe: true, type: 'pause' });
    await hub.send({ tohe: true, type: 'pause', reason: 'from a newer hub' });
    await hub.send({ tohe: true, type: 'pause', extra: 1 });
    await hub.send({ tohe: 1, type: 'pause' });
    expect(calls).toEqual(['pause', 'pause 2', 'resume', 'pause 2', 'pause 2', 'pause 2']);
  });

  it('calls every listener even when one throws, and reports the error', async () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const { hub, session } = await connected();
    const calls: string[] = [];
    session.onPause(() => {
      throw new Error('game bug');
    });
    session.onPause(() => calls.push('second'));
    await hub.send({ tohe: true, type: 'pause' });
    expect(calls).toEqual(['second']);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'game bug' }));
  });
});

describe('settings (ADR-0013)', () => {
  it('updates muted and theme, and tells every listener once per change until it stops', async () => {
    const { hub, session } = await connected();
    expect(session).toMatchObject({ muted: true, theme: 'light' });
    const calls: unknown[] = [];
    const stop = session.onSettings((settings) => calls.push(settings));
    session.onSettings(() => calls.push('second'));
    await hub.send({ tohe: true, type: 'settings', theme: 'dark', muted: true });
    await hub.send({ tohe: true, type: 'settings', theme: 'dark', muted: true });
    expect(session).toMatchObject({ muted: true, theme: 'dark' });
    stop();
    await hub.send({ tohe: true, type: 'settings', theme: 'dark', muted: false, extra: 1 });
    await hub.send({ tohe: true, type: 'settings', theme: 'dim', muted: true });
    expect(session).toMatchObject({ muted: false, theme: 'dark' });
    expect(calls).toEqual([
      { theme: 'dark', muted: true, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
      'second',
      'second',
    ]);
  });

  it('ignores settings on the window', async () => {
    const { hub, session } = await connected();
    hub.sendWindow({ tohe: true, type: 'settings', theme: 'dark', muted: false });
    await hub.settle();
    expect(session).toMatchObject({ muted: true, theme: 'light' });
  });
});

describe('a game that holds the whole screen (ADR-0018)', () => {
  const none = { top: 0, right: 0, bottom: 0, left: 0 };
  const upright = { top: 47, right: 0, bottom: 34, left: 0 };
  const sideways = { top: 0, right: 47, bottom: 21, left: 47 };
  const settings = { tohe: true, type: 'settings', theme: 'light', muted: true };
  /** What the game sent since `ready`. */
  const sent = (hub: FakeHub) =>
    hub.received
      .filter(({ via }) => via === 'port')
      .flatMap(({ message }) => (message.type === 'ready' ? [] : [message]));

  it('has the insets of init, then of each settings that carries them', async () => {
    const hub = new FakeHub();
    const connecting = connect({ manifest, port: hub });
    hub.sendInit({ ...init, insets: upright });
    const session = await connecting;
    expect(session.insets).toEqual(upright);
    const calls: unknown[] = [];
    session.onSettings((next) => calls.push(next));
    await hub.send({ ...settings, insets: sideways });
    await hub.send({ ...settings, insets: sideways });
    expect(session.insets).toEqual(sideways);
    expect(calls).toEqual([{ theme: 'light', muted: true, insets: sideways }]);
    await hub.send({ ...settings, muted: false });
    expect(session.insets).toEqual(sideways);
  });

  it('tells the hub the language the player chose, and nothing when it is the one in use (ADR-0023)', async () => {
    const { hub, session } = await connected();
    session.setLocale(session.locale);
    const other = session.locale === 'en' ? 'vi' : 'en';
    session.setLocale(other);
    await hub.send(settings);
    expect(sent(hub)).toEqual([{ tohe: true, type: 'language', locale: other }]);
  });

  it('asks the hub to invite a friend (ADR-0024)', async () => {
    const { hub, session } = await connected();
    session.invite();
    await hub.send(settings);
    expect(sent(hub)).toEqual([{ tohe: true, type: 'invite' }]);
  });

  it('has zeros from a hub that sends none', async () => {
    const { session } = await connected();
    expect(session.insets).toEqual(none);
  });

  it('switches the sound at once, tells the hub, and hears no echo', async () => {
    const { hub, session } = await connected();
    const calls: boolean[] = [];
    session.onSettings(({ muted }) => calls.push(muted));
    session.setMuted(true);
    expect(calls).toEqual([]);
    session.setMuted(false);
    expect(session.muted).toBe(false);
    await hub.send({ ...settings, muted: false });
    expect(calls).toEqual([false]);
    expect(sent(hub)).toEqual([{ tohe: true, type: 'sound', muted: false }]);
  });

  it('leaves after the save sent before it', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 4 });
    // The SDK looks at the data before it sends, in the same turn.
    session.leave();
    await hub.settle();
    expect(sent(hub).map(({ type }) => type)).toEqual(['save', 'leave']);
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await saving;
  });

  it('answers back with false when nobody listens', async () => {
    const { hub } = await connected();
    await hub.send({ tohe: true, type: 'back', requestId: 'b1' });
    await hub.settle();
    expect(sent(hub)).toEqual([{ tohe: true, type: 'backed', requestId: 'b1', stay: false }]);
  });

  it('asks the newest callback first, until one stays; one that throws does not hold the player', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const { hub, session } = await connected();
    const asked: string[] = [];
    session.onBack(() => {
      asked.push('pause');
      return asked.length > 3;
    });
    const closed = session.onBack(() => {
      asked.push('panel');
      return true;
    });
    const back = async (requestId: string) => {
      await hub.send({ tohe: true, type: 'back', requestId });
      await hub.settle();
      return sent(hub).at(-1);
    };
    expect(await back('1')).toMatchObject({ requestId: '1', stay: true });
    expect(asked).toEqual(['panel']);
    closed();
    expect(await back('2')).toMatchObject({ requestId: '2', stay: false });
    session.onBack(() => {
      throw new Error('broken');
    });
    expect(await back('3')).toMatchObject({ requestId: '3', stay: false });
    expect(reported).toHaveBeenCalledOnce();
    expect(await back('4')).toMatchObject({ requestId: '4', stay: true });
  });
});

describe('save', () => {
  it('sends save and resolves on saved ok', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 4 });
    await hub.settle();
    expect(hub.received.at(-1)?.message).toEqual({ tohe: true, type: 'save', requestId: '1', data: { taps: 4 } });
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await expect(saving).resolves.toBeUndefined();
  });

  it('matches answers to requests by id', async () => {
    const { hub, session } = await connected();
    const first = session.save({ taps: 1 });
    const second = session.save({ taps: 2 });
    const refused = expect(second).rejects.toMatchObject({ code: 'storage-failed' });
    await hub.send({ tohe: true, type: 'saved', requestId: '2', ok: false, error: 'storage-failed' });
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await expect(first).resolves.toBeUndefined();
    await refused;
  });

  it(`rejects with save-timeout after ${SAVE_TIMEOUT_MS} ms without an answer, and ignores a late saved`, async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 1 });
    const outcome = expect(saving).rejects.toMatchObject({ name: 'GameSdkError', code: 'save-timeout' });
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS - 1);
    expect(await settled(hub, saving)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await outcome;

    const next = session.save({ taps: 2 });
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    expect(await settled(hub, next)).toBe(false);
    await hub.send({ tohe: true, type: 'saved', requestId: '2', ok: true });
    await expect(next).resolves.toBeUndefined();
  });

  it('does not time out a save that was answered', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 1 });
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS * 2);
    await expect(saving).resolves.toBeUndefined();
  });

  it('refuses a save over the declared budget before sending it', async () => {
    const { hub, session } = await connected();
    const error = await session.save({ text: 'x'.repeat(100) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GameSdkError);
    expect(error).toMatchObject({ code: 'too-large' });
    await hub.settle();
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('uses the default budget when the manifest declares none', async () => {
    const { budgets: _, ...withoutBudgets } = manifest;
    const { hub, session } = await connected(new FakeHub(), withoutBudgets);
    void session.save({ text: 'x'.repeat(1000) }).catch(() => {});
    await hub.settle();
    expect(hub.types()).toEqual(['hello', 'ready', 'save']);
    await expect(session.save('x'.repeat(64 * 1024))).rejects.toMatchObject({ code: 'too-large' });
  });

  it('refuses null and data that is not JSON before sending it', async () => {
    const { hub, session } = await connected();
    await expect(session.save(null)).rejects.toMatchObject({ code: 'invalid' });
    await expect(session.save({ when: new Date(0) } as never)).rejects.toMatchObject({ code: 'invalid' });
    await expect(session.save(JSON.parse('{"__proto__": 1}'))).rejects.toMatchObject({ code: 'invalid' });
    await hub.settle();
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('rejects deep data, never throws: 65 and 10,000 levels', async () => {
    const { budgets: _, ...withoutBudgets } = manifest;
    const { hub, session } = await connected(new FakeHub(), withoutBudgets);
    for (const depth of [65, 10_000]) {
      let deep: unknown = 0;
      for (let i = 0; i < depth; i++) deep = [deep];
      let result: Promise<void> | undefined;
      expect(() => {
        result = session.save(deep as never);
      }).not.toThrow();
      await expect(result).rejects.toMatchObject({ code: 'invalid' });
    }
    await hub.settle();
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('maps an error code it does not know to save-failed, so save always settles', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 1 });
    const outcome = expect(saving).rejects.toMatchObject({ name: 'GameSdkError', code: 'save-failed' });
    await hub.send({ tohe: true, type: 'saved', requestId: '1', ok: false, error: 'rate-limited', retryAfter: 5 });
    await outcome;
  });

  it('refuses to save when the manifest does not declare save', async () => {
    const { hub, session } = await connected(new FakeHub(), { ...manifest, capabilities: [] as never });
    await expect(session.save({ taps: 1 })).rejects.toMatchObject({ code: 'not-declared' });
    await hub.settle();
    expect(hub.types()).toEqual(['hello', 'ready']);
  });
});

describe('the service worker (packet K5c, O5)', () => {
  const GAME = 'https://game-hello.example';

  /** Stubs `navigator` and the document's `location`; records each registration and what the hub had by then. */
  const register = (documentUrl = `${GAME}/1.0.0/index.html#hub=x`) => {
    const calls: { script: string; scope: string | undefined; at: string[] }[] = [];
    let hub: FakeHub | undefined;
    vi.stubGlobal('location', { href: documentUrl });
    vi.stubGlobal('navigator', {
      onLine: true,
      serviceWorker: {
        register: (script: string, options?: { scope?: string }) => {
          calls.push({ script, scope: options?.scope, at: hub?.types() ?? [] });
          return Promise.resolve({});
        },
      },
    });
    return { calls, use: (h: FakeHub) => (hub = h) };
  };

  it("registers the folder's sw.js once the handshake is done, and not before", async () => {
    const { calls, use } = register();
    const hub = use(new FakeHub());
    const session = connect({ manifest, port: hub });
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 2);
    expect(calls).toEqual([]);
    hub.sendInit();
    await session;
    await hub.settle();
    expect(calls).toEqual([
      { script: `${GAME}/1.0.0/sw.js`, scope: `${GAME}/1.0.0/`, at: ['hello', 'hello', 'hello'] },
    ]);
    expect(hub.types().at(-1)).toBe('ready');
  });

  it('registers the same worker and scope for an entry in a subfolder', async () => {
    const { calls } = register(`${GAME}/1.0.0/play/index.html#hub=x`);
    await connected(new FakeHub(), { ...manifest, entry: 'play/index.html' });
    expect(calls.map(({ script, scope }) => ({ script, scope }))).toEqual([
      { script: `${GAME}/1.0.0/sw.js`, scope: `${GAME}/1.0.0/` },
    ]);
  });

  it('registers the worker the game names, and none when it says false', async () => {
    const { calls } = register();
    const named = new FakeHub();
    const first = connect({ manifest, port: named, worker: 'offline.js' });
    named.sendInit();
    await first;
    const none = new FakeHub();
    const second = connect({ manifest, port: none, worker: false });
    none.sendInit();
    await second;
    expect(calls.map((call) => call.script)).toEqual([`${GAME}/1.0.0/offline.js`]);
  });

  it('connects when registration fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('location', { href: `${GAME}/1.0.0/index.html` });
    vi.stubGlobal('navigator', { onLine: true, serviceWorker: { register: () => Promise.reject(new Error('404')) } });
    const { hub, session } = await connected();
    expect(session.seed).toBe(1234);
    await hub.settle();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
