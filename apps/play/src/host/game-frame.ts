// The game-frame seam (packet K5a, H4; ADR-0008; Game Contract §6): the only module that touches the game's iframe.
// It owns the iframe's attributes and its `src` with `#hub=`, the check on a window message from the frame, the target
// origin of `init`, and the count of the frame's `load` events. The session talks to it through `GameFrame`.
import type { ExactInitMessage } from '@toheplay/contract';
import type { HubGame } from '../hub-game.ts';

/** What a session needs of the frame. */
export interface GameFrame {
  /** The game's own origin. */
  readonly gameOrigin: string;
  /** Calls `listener` with each window message that passes the check of §6.2; returns a function that stops it. */
  onMessage(listener: (data: unknown) => void): () => void;
  /** Posts `init` to the game's origin, transferring `port`: the session's only channel from then on. */
  postInit(message: ExactInitMessage, port: MessagePort): void;
  /** Calls `listener` when the frame loads a second document: the game navigated itself (§6.1). */
  onNavigated(listener: () => void): () => void;
  /** Removes the frame; the session ends with it. */
  remove(): void;
}

/** The iframe's sandbox (§6.1): the game keeps its own origin, never the hub's. */
export const GAME_SANDBOX = 'allow-scripts allow-same-origin';

/** The URL of a game's document: `<game origin>/<version>/<entry>#hub=<hub origin>` (§5, §6.2). */
export function gameDocumentUrl(game: Pick<HubGame, 'version' | 'entry'>, gameOrigin: string, hubOrigin: string) {
  return `${gameOrigin}/${game.version}/${game.entry}#hub=${encodeURIComponent(hubOrigin)}`;
}

/** The check of §6.2: the message's source is the frame **and** its origin is the game's. */
export function isFromFrame(
  event: Pick<MessageEvent, 'source' | 'origin'>,
  frameWindow: MessageEventSource | null,
  gameOrigin: string,
): boolean {
  return frameWindow !== null && event.source === frameWindow && event.origin === gameOrigin;
}

export interface GameFrameOptions {
  readonly container: HTMLElement;
  readonly game: HubGame;
  readonly gameOrigin: string;
  readonly hubOrigin: string;
  /** The hub's window, which receives the game's window messages. */
  readonly hubWindow?: Window;
}

/** Creates the game's iframe in `container` and starts loading the game. */
export function createGameFrame(options: GameFrameOptions): GameFrame {
  const { container, game, gameOrigin, hubOrigin } = options;
  const hubWindow = options.hubWindow ?? window;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', GAME_SANDBOX);
  iframe.setAttribute('title', game.title.vi);
  iframe.dataset.game = game.id;
  iframe.className = 'game-frame';
  iframe.src = gameDocumentUrl(game, gameOrigin, hubOrigin);

  const navigated = new Set<() => void>();
  let loads = 0;
  const onLoad = () => {
    loads += 1;
    if (loads >= 2) for (const listener of [...navigated]) listener();
  };
  iframe.addEventListener('load', onLoad);
  const stops = new Set<() => void>();
  container.append(iframe);

  return {
    gameOrigin,
    onMessage(listener) {
      const handle = (event: MessageEvent) => {
        if (isFromFrame(event, iframe.contentWindow, gameOrigin)) listener(event.data);
      };
      hubWindow.addEventListener('message', handle);
      const stop = () => {
        hubWindow.removeEventListener('message', handle);
        stops.delete(stop);
      };
      stops.add(stop);
      return stop;
    },
    postInit(message, port) {
      iframe.contentWindow?.postMessage(message, gameOrigin, [port]);
    },
    onNavigated(listener) {
      navigated.add(listener);
      return () => navigated.delete(listener);
    },
    remove() {
      for (const stop of [...stops]) stop();
      navigated.clear();
      iframe.removeEventListener('load', onLoad);
      iframe.remove();
    },
  };
}
