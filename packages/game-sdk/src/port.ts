import type { GameMessage } from '@toheplay/contract';
import { GameSdkError } from './errors.ts';

/**
 * How the SDK reaches the hub's window, until `init`: it sends `hello` there and takes `init` from there, with the
 * `MessagePort` the hub transfers in it. After `init` every message goes over that port (Game Contract §6.2). The
 * browser binding is `browserPort()`; tests inject a fake.
 */
export interface Port {
  /** Sends one message to the hub. */
  post(message: GameMessage): void;
  /**
   * Calls `listener` with every message from the hub and the ports transferred with it (`event.ports`); returns a
   * function that stops it.
   */
  onMessage(listener: (data: unknown, ports: readonly MessagePort[]) => void): () => void;
}

/** The parts of `window` the browser binding uses. */
export type PortWindow = Pick<Window, 'location' | 'parent' | 'addEventListener' | 'removeEventListener'>;

/**
 * The hub's origin from the game's URL fragment, `#hub=<origin>`, or `undefined` when there is none or it is not an
 * `http:` or `https:` origin. Spec: docs/architecture/contracts/game-contract.md §6.2.
 */
export function hubOriginFromHash(hash: string): string | undefined {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('hub');
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value); // not URL.canParse: older Safari lacks it
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  return url.origin === value ? value : undefined;
}

/**
 * The port over `window.parent`: posts only to the hub's origin from the fragment, and hears only messages whose
 * source is `window.parent` and whose origin is that origin. Throws `no-hub` when the fragment holds no origin.
 */
export function browserPort(win: PortWindow = window): Port {
  const hubOrigin = hubOriginFromHash(win.location.hash);
  if (!hubOrigin) throw new GameSdkError('no-hub', 'the game URL has no #hub=<origin>; it must be loaded by the hub');
  return {
    post: (message) => win.parent.postMessage(message, hubOrigin),
    onMessage: (listener) => {
      const handle = (event: MessageEvent) => {
        if (event.source === win.parent && event.origin === hubOrigin) listener(event.data, event.ports);
      };
      win.addEventListener('message', handle);
      return () => win.removeEventListener('message', handle);
    },
  };
}
