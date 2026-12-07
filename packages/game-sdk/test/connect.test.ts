import type { GameMessage } from '@toheplay/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, GameSdkError, HELLO_INTERVAL_MS, type Port } from '../src/index.ts';

/** A fake hub on the other end of the port. Messages are cloned, as `postMessage` does. */
class FakeHub implements Port {
  readonly received: GameMessage[] = [];
  private readonly listeners = new Set<(data: unknown) => void>();

  post(message: GameMessage): void {
    this.received.push(structuredClone(message));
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
    hub.send({ ...init, extra: true });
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
    hub.send({ tohe: true, type: 'pause', extra: 1 });
    expect(calls).toEqual(['pause', 'pause 2', 'resume', 'pause 2']);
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
    expect(hub.types()).toEqual(['hello', 'ready']);
  });

  it('refuses to save when the manifest does not declare save', async () => {
    const { hub, session } = await connected(new FakeHub(), { ...manifest, capabilities: [] as never });
    await expect(session.save({ taps: 1 })).rejects.toMatchObject({ code: 'not-declared' });
    expect(hub.types()).toEqual(['hello', 'ready']);
  });
});
