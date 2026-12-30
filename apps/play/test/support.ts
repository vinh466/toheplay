// What the unit tests share: a fake game frame whose game holds the real other end of the session's MessageChannel.
import { type ExactInitMessage, exactHubMessageSchema } from '@toheplay/contract';
import type { GameFrame } from '../src/host/game-frame.ts';
import type { HubGame } from '../src/hub-game.ts';

export const game: HubGame = {
  id: 'hello',
  version: '1.0.0',
  entry: 'index.html',
  title: { vi: 'Xin chào', en: 'Hello' },
  capabilities: ['save'],
  saveBytes: 100,
  orientation: 'any',
  screen: 'bar',
};

export const hello = { tohe: true, type: 'hello', protocol: 1, id: 'hello', version: '1.0.0' };

/**
 * Every message a hub sent in any test that does not pass `exactHubMessageSchema` (contract §4.1: senders are exact).
 * Each test file checks it is empty after each test.
 */
export const inexactSent: unknown[] = [];

function checkSent(message: unknown): void {
  if (!exactHubMessageSchema.safeParse(message).success) inexactSent.push(message);
}

/** A frame the test plays the game in: window messages in, `init` and the port out. */
export class FakeFrame implements GameFrame {
  readonly gameOrigin = 'https://game-hello.toheplay.localhost:8443';
  removed = false;
  init: ExactInitMessage | undefined;
  port: MessagePort | undefined;
  /** Every message the hub sent the game on the port. */
  readonly received: { type?: string; requestId?: string; ok?: boolean; error?: string }[] = [];
  private readonly messages = new Set<(data: unknown) => void>();
  private readonly navigations = new Set<() => void>();

  onMessage(listener: (data: unknown) => void): () => void {
    this.messages.add(listener);
    return () => this.messages.delete(listener);
  }

  postInit(message: ExactInitMessage, port: MessagePort): void {
    this.init = structuredClone(message);
    checkSent(this.init);
    this.port = port;
    port.addEventListener('message', (event: MessageEvent) => {
      checkSent(event.data);
      this.received.push(event.data);
    });
    port.start();
  }

  onNavigated(listener: () => void): () => void {
    this.navigations.add(listener);
    return () => this.navigations.delete(listener);
  }

  remove(): void {
    this.removed = true;
    this.port?.close();
  }

  /** A window message from the game's document that passed the frame's check. */
  fromWindow(data: unknown): void {
    for (const listener of [...this.messages]) listener(structuredClone(data));
  }

  /** A message from the game on the session's port. */
  send(data: unknown): void {
    if (!this.port) throw new Error('no init yet');
    this.port.postMessage(data);
  }

  navigate(): void {
    for (const listener of [...this.navigations]) listener();
  }

  types(): (string | undefined)[] {
    return this.received.map((m) => m.type);
  }

  /** How many listeners the session keeps on the window. */
  listening(): number {
    return this.messages.size;
  }
}

/** Lets the event loop run until `check` holds, or fails after `turns` turns. Needs real `setImmediate`. */
export async function eventually(check: () => boolean, turns = 500): Promise<void> {
  for (let i = 0; i < turns; i++) {
    if (check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  if (!check()) throw new Error('the condition never held');
}

/** Lets the event loop run `turns` turns, for checks that something did not happen. */
export async function settle(turns = 50): Promise<void> {
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve));
}
