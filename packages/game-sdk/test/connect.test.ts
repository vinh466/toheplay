import { exactGameMessageSchema, type GameMessage, MAX_SAVE_BYTES } from '@toheplay/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, GameSdkError, HELLO_INTERVAL_MS, type Port } from '../src/index.ts';

/** Every hub of the current test; afterEach checks that the SDK sent each of them only exact messages. */
const hubs: FakeHub[] = [];

/** A fake hub on the other end of the port. Messages are cloned, as `postMessage` does. */
class FakeHub implements Port {
  readonly received: GameMessage[] = [];
  readonly inexact: unknown[] = [];
  private readonly listeners = new Set<(data: unknown) => void>();

  constructor() {
    hubs.push(this);
  }

  post(message: GameMessage): void {
    const copy = structuredClone(message);
    if (!exactGameMessageSchema(MAX_SAVE_BYTES).safeParse(copy).success) this.inexact.push(copy);
    this.received.push(copy);
  }

  onMessage(listener: (data: unknown) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  send(data: unknown): void {
    for (const listener of [...this.listeners]) listener(structuredClone(data));
  }

  types(): string[] {
    return this.received.map((m) => m.type);
  }

  listening(): number {
    return this.listeners.size;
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

const init = { tohe: true, type: 'init', protocol: 1, seed: 1234, save: { taps: 3 }, locale: 'vi', muted: true };

async function connected(hub = new FakeHub(), m: typeof manifest | Omit<typeof manifest, 'budgets'> = manifest) {
  const session = connect({ manifest: m, port: hub });
  hub.send(init);
  return { hub, session: await session };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const hub of hubs.splice(0)) expect(hub.inexact).toEqual([]);
});

describe('the handshake', () => {
  it('sends hello, takes init, answers ready and holds what init carried', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    expect(hub.received).toEqual([{ tohe: true, type: 'hello', protocol: 1, id: 'hello', version: '1.0.0' }]);
    hub.send(init);
    const session = await pending;
    expect(hub.types()).toEqual(['hello', 'ready']);
    expect(session).toMatchObject({ seed: 1234, lastSave: { taps: 3 }, locale: 'vi', muted: true });
  });

  it('retries hello until init arrives, then stops', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(hub.types()).toEqual(['hello', 'hello', 'hello', 'hello', 'hello']);
    hub.send(init);
    await pending;
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(hub.types()).toEqual(['hello', 'hello', 'hello', 'hello', 'hello', 'ready']);
  });

  it('ignores messages that do not parse while it waits', async () => {
    const hub = new FakeHub();
    const pending = connect({ manifest, port: hub });
    hub.send({ ...init, protocol: 2 });
    hub.send({ ...init, seed: -1 });
    hub.send({ ...init, type: 'start' });
    hub.send({ tohe: true, type: 'pause' });
    hub.send('init');
    expect(hub.types()).toEqual(['hello']);
    hub.send({ ...init, save: null });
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
    hub.send({ ...init, theme: 'dark', telemetry: { level: 1 } });
    const session = await pending;
    expect(session).toMatchObject({ seed: 1234, lastSave: { taps: 3 }, locale: 'vi', muted: true });
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('completes when the port answers hello synchronously', async () => {
    const listeners: ((data: unknown) => void)[] = [];
    const sent: string[] = [];
    const port: Port = {
      post: (message) => {
        sent.push(message.type);
        if (message.type === 'hello') for (const listener of listeners) listener(init);
      },
      onMessage: (listener) => {
        listeners.push(listener);
        return () => {};
      },
    };
    await expect(connect({ manifest, port })).resolves.toMatchObject({ seed: 1234 });
    await vi.advanceTimersByTimeAsync(HELLO_INTERVAL_MS * 4);
    expect(sent).toEqual(['hello', 'ready']);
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

  it('answers only the first init', async () => {
    const { hub } = await connected();
    hub.send(init);
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('refuses a manifest that does not parse', async () => {
    await expect(connect({ manifest: { ...manifest, protocol: 2 as 1 }, port: new FakeHub() })).rejects.toMatchObject({
      code: 'invalid',
    });
  });
});

describe('pause and resume', () => {
  it('delivers pause and resume to every listener until it stops', async () => {
    const { hub, session } = await connected();
    const calls: string[] = [];
    const stopPause = session.onPause(() => calls.push('pause'));
    session.onPause(() => calls.push('pause 2'));
    session.onResume(() => calls.push('resume'));
    hub.send({ tohe: true, type: 'pause' });
    hub.send({ tohe: true, type: 'resume' });
    stopPause();
    hub.send({ tohe: true, type: 'pause' });
    hub.send({ tohe: true, type: 'pause', reason: 'from a newer hub' });
    hub.send({ tohe: true, type: 'pause', extra: 1 });
    hub.send({ tohe: 1, type: 'pause' });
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
    expect(() => hub.send({ tohe: true, type: 'pause' })).not.toThrow();
    expect(calls).toEqual(['second']);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'game bug' }));
  });
});

describe('save', () => {
  it('sends save and resolves on saved ok', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 4 });
    expect(hub.received.at(-1)).toEqual({ tohe: true, type: 'save', requestId: '1', data: { taps: 4 } });
    hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await expect(saving).resolves.toBeUndefined();
  });

  it('matches answers to requests by id', async () => {
    const { hub, session } = await connected();
    const first = session.save({ taps: 1 });
    const second = session.save({ taps: 2 });
    hub.send({ tohe: true, type: 'saved', requestId: '2', ok: false, error: 'storage-failed' });
    hub.send({ tohe: true, type: 'saved', requestId: '1', ok: true });
    await expect(first).resolves.toBeUndefined();
    await expect(second).rejects.toMatchObject({ code: 'storage-failed' });
  });

  it('refuses a save over the declared budget before sending it', async () => {
    const { hub, session } = await connected();
    const error = await session.save({ text: 'x'.repeat(100) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GameSdkError);
    expect(error).toMatchObject({ code: 'too-large' });
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('uses the default budget when the manifest declares none', async () => {
    const { budgets: _, ...withoutBudgets } = manifest;
    const { hub, session } = await connected(new FakeHub(), withoutBudgets);
    void session.save({ text: 'x'.repeat(1000) });
    expect(hub.types()).toEqual(['hello', 'ready', 'save']);
    await expect(session.save('x'.repeat(64 * 1024))).rejects.toMatchObject({ code: 'too-large' });
  });

  it('refuses null and data that is not JSON before sending it', async () => {
    const { hub, session } = await connected();
    await expect(session.save(null)).rejects.toMatchObject({ code: 'invalid' });
    await expect(session.save({ when: new Date(0) } as never)).rejects.toMatchObject({ code: 'invalid' });
    await expect(session.save(JSON.parse('{"__proto__": 1}'))).rejects.toMatchObject({ code: 'invalid' });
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
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('maps an error code it does not know to save-failed, so save always settles', async () => {
    const { hub, session } = await connected();
    const saving = session.save({ taps: 1 });
    hub.send({ tohe: true, type: 'saved', requestId: '1', ok: false, error: 'rate-limited', retryAfter: 5 });
    await expect(saving).rejects.toMatchObject({ name: 'GameSdkError', code: 'save-failed' });
  });

  it('refuses to save when the manifest does not declare save', async () => {
    const { hub, session } = await connected(new FakeHub(), { ...manifest, capabilities: [] as never });
    await expect(session.save({ taps: 1 })).rejects.toMatchObject({ code: 'not-declared' });
    expect(hub.types()).toEqual(['hello', 'ready']);
  });
});
