import {
  type GameManifestInput,
  type GameMessage,
  HANDSHAKE_TIMEOUT_MS,
  type HelloMessage,
  hubMessageSchema,
  type Insets,
  inspectSaveData,
  type JsonValue,
  type Locale,
  manifestSchema,
  PROTOCOL_VERSION,
  SAVE_ERROR_CODES,
  SAVE_TIMEOUT_MS,
  type SaveErrorCode,
  type Theme,
} from '@toheplay/contract';
import { GameSdkError } from './errors.ts';
import { browserPort, type Port } from './port.ts';
import { registerWorker, WORKER_FILE, workerLocation } from './register-worker.ts';

/** How often `hello` is repeated until `init` arrives. `[A]`: not measured yet. */
export const HELLO_INTERVAL_MS = 250;

export interface ConnectOptions {
  /**
   * The game's own `game.json`, typically imported as JSON. Typed loosely because a JSON import has no literal
   * types; `connect()` parses it against the contract and rejects with `invalid` when it does not parse.
   */
  manifest: GameManifestInput | Record<string, unknown>;
  /** The channel to the hub. Default: `browserPort()`, over `window.parent`. */
  port?: Port;
  /**
   * The game's service worker, which keeps its files for offline play (Game Contract §11). The SDK registers it once
   * the session has started, when the page is online, with the game's folder `/<version>/` as its scope. A path
   * relative to that folder, whatever folder the entry is in. Default: `sw.js`, which `tohe-game-sw` writes at the
   * top of the build. `false`: register none.
   */
  worker?: string | false;
}

/** The settings a game follows during play (ADR-0013). */
export interface Settings {
  readonly theme: Theme;
  readonly muted: boolean;
  /** What the notch and the home bar take of the game's frame on each side, in CSS pixels (ADR-0018). */
  readonly insets: Insets;
}

/** For a hub that sends no insets: one before ADR-0018, and any that has its bar above the game. */
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

function sameSettings(a: Settings, b: Settings): boolean {
  return (
    a.theme === b.theme &&
    a.muted === b.muted &&
    a.insets.top === b.insets.top &&
    a.insets.right === b.insets.right &&
    a.insets.bottom === b.insets.bottom &&
    a.insets.left === b.insets.left
  );
}

/** The device's theme, for a hub too old to send one (before ADR-0013). */
function deviceTheme(): Theme {
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** A game's session with the hub, after the handshake. */
export interface Session {
  /** The seed for all of the game's randomness: a 32-bit unsigned integer. */
  readonly seed: number;
  /** The last save of this game, possibly from an earlier version, or `null` when there is none. */
  readonly lastSave: JsonValue | null;
  readonly locale: Locale;
  /** Whether the game must stay silent now: from `init`, then from each `settings`. */
  readonly muted: boolean;
  /** The hub's theme now, `light` or `dark`: from `init`, then from each `settings`. */
  readonly theme: Theme;
  /**
   * What the notch and the home bar take of the frame on each side now, in CSS pixels: from `init`, then from each
   * `settings`. Zeros unless the manifest has `screen: "whole"` (ADR-0018).
   */
  readonly insets: Insets;
  /**
   * Saves `data`. Resolves when the hub has stored it; rejects with a `GameSdkError`, never throws. Always settles:
   * without an answer within `SAVE_TIMEOUT_MS` it rejects with `save-timeout`.
   */
  save(data: JsonValue): Promise<void>;
  /** Calls `callback` on every `pause`; returns a function that stops it. */
  onPause(callback: () => void): () => void;
  /** Calls `callback` on every `resume`; returns a function that stops it. */
  onResume(callback: () => void): () => void;
  /**
   * Calls `callback` with the new settings whenever the hub changes one during play, paused or not; returns a function
   * that stops it. Read `theme`, `muted` and `insets` when subscribing: a change sent before is not replayed. It is also
   * called when the game itself calls `setMuted()`.
   */
  onSettings(callback: (settings: Settings) => void): () => void;
  /**
   * The player switched the sound inside the game. `muted` changes at once and `onSettings` hears it; the hub keeps it
   * for the next game too. Under a hub before ADR-0018 it holds for this session only.
   */
  setMuted(muted: boolean): void;
  /**
   * The player chose a language inside the game. The hub keeps it for every game and opens this one again in it, from
   * the last save: save first what is not saved yet. Nothing changes in this session.
   */
  setLocale(locale: Locale): void;
  /**
   * The player wants to invite a friend to this game (ADR-0024). The hub pauses the game, shows its own sheet with the
   * link over it, and resumes it after; the game never sees the link. An older hub ignores it.
   */
  invite(): void;
  /**
   * The player leaves: the hub stores the last save and shows the shelf. Saves sent before are stored first. A hub
   * before ADR-0018 ignores it, and has its own bar with the way out.
   */
  leave(): void;
  /**
   * Calls `callback` when the player goes back (the phone's button or gesture, the browser's arrow), paused or not; only
   * a game with `screen: "whole"` is asked. Return `true` when that closed something or opened the pause: the player
   * stays. Return `false` to let the player leave. The newest callback is asked first and the first `true` ends it, so an
   * open panel can listen on its own; without a callback the player leaves. Returns a function that stops it.
   */
  onBack(callback: () => boolean): () => void;
}

/** Reports an error thrown by a game's callback without stopping the other callbacks. */
function report(error: unknown): void {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else console.error(error);
}

function isSaveErrorCode(code: string): code is SaveErrorCode {
  return (SAVE_ERROR_CODES as readonly string[]).includes(code);
}

/**
 * Connects to the hub: sends `hello` until an `init` that carries a `MessagePort` arrives, answers `ready` on that
 * port, and resolves with the session. From `init` on, every message goes over the port and the window is no longer
 * heard (Game Contract §6.2). Rejects with `handshake-timeout` after 10 s. Register `onPause` and `onResume` right
 * after `await connect()`, before any other `await`, and no `pause` is missed.
 * Spec: docs/architecture/contracts/game-contract.md §5.
 */
export function connect(options: ConnectOptions): Promise<Session> {
  const parsed = manifestSchema.safeParse(options.manifest);
  if (!parsed.success) return Promise.reject(new GameSdkError('invalid', 'the manifest does not parse'));
  const manifest = parsed.data;
  let port: Port;
  try {
    port = options.port ?? browserPort();
  } catch (error) {
    return Promise.reject(error);
  }

  const canSave = manifest.capabilities.includes('save');
  const pending = new Map<
    string,
    { resolve: () => void; reject: (error: GameSdkError) => void; timer: ReturnType<typeof setTimeout> }
  >();
  const pauseListeners = new Set<() => void>();
  const resumeListeners = new Set<() => void>();
  const settingsListeners = new Set<(settings: Settings) => void>();
  const backListeners = new Set<() => boolean>();
  let settings: Settings = { theme: 'light', muted: false, insets: NO_INSETS };
  let lastRequest = 0;
  /** The port the hub transferred in `init`: the session's only channel once connected. */
  let session: MessagePort | undefined;
  const send = (message: GameMessage) => (session as MessagePort).postMessage(message);

  const save = async (data: JsonValue): Promise<void> => {
    if (!canSave) throw new GameSdkError('not-declared', 'the manifest does not declare "save"');
    const problem = inspectSaveData(data, manifest.budgets.saveBytes);
    if (problem === 'too-large') {
      throw new GameSdkError('too-large', `save data is over the budget of ${manifest.budgets.saveBytes} bytes`);
    }
    if (problem) throw new GameSdkError('invalid', 'save data must be JSON, not null, and within the depth limit');
    lastRequest += 1;
    const requestId = String(lastRequest);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // A `saved` that arrives later finds nothing pending and is ignored.
        pending.delete(requestId);
        reject(new GameSdkError('save-timeout', `no answer to save ${requestId} within ${SAVE_TIMEOUT_MS} ms`));
      }, SAVE_TIMEOUT_MS);
      pending.set(requestId, { resolve, reject, timer });
      try {
        send({ tohe: true, type: 'save', requestId, data });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(requestId);
        reject(error);
      }
    });
  };

  const listen = (listeners: Set<() => void>) => (callback: () => void) => {
    listeners.add(callback);
    return () => {
      listeners.delete(callback);
    };
  };

  const notify = (listeners: Set<() => void>) => {
    for (const callback of [...listeners]) {
      try {
        callback();
      } catch (error) {
        report(error);
      }
    }
  };

  const follow = (next: Settings) => {
    if (sameSettings(next, settings)) return;
    settings = next;
    for (const callback of [...settingsListeners]) {
      try {
        callback(next);
      } catch (error) {
        report(error);
      }
    }
  };

  /** Whether the game used a "back": its callbacks from the newest to the oldest, until one says so. */
  const usesBack = (): boolean => {
    for (const callback of [...backListeners].reverse()) {
      try {
        if (callback()) return true;
      } catch (error) {
        report(error);
      }
    }
    return false;
  };

  return new Promise((resolve, reject) => {
    const hello: HelloMessage = {
      tohe: true,
      type: 'hello',
      protocol: PROTOCOL_VERSION,
      id: manifest.id,
      version: manifest.version,
    };
    let retry: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let stop = () => {};
    const fail = (error: unknown) => {
      clearInterval(retry);
      clearTimeout(timeout);
      stop();
      reject(error);
    };
    const sendHello = () => {
      try {
        port.post(hello);
      } catch (error) {
        fail(error);
      }
    };

    /** Every hub message after `init`, from the port. */
    const onSessionMessage = (event: MessageEvent) => {
      const result = hubMessageSchema.safeParse(event.data);
      if (!result.success) return;
      const message = result.data;
      if (message.type === 'init') return;
      if (message.type === 'saved') {
        const request = pending.get(message.requestId);
        if (!request) return;
        pending.delete(message.requestId);
        clearTimeout(request.timer);
        if (message.ok) request.resolve();
        else {
          const code = isSaveErrorCode(message.error) ? message.error : 'save-failed';
          request.reject(new GameSdkError(code, `the hub refused the save: ${message.error}`));
        }
        return;
      }
      if (message.type === 'settings') {
        follow({ theme: message.theme, muted: message.muted, insets: message.insets ?? settings.insets });
        return;
      }
      if (message.type === 'back') {
        send({ tohe: true, type: 'backed', requestId: message.requestId, stay: usesBack() });
        return;
      }
      notify(message.type === 'pause' ? pauseListeners : resumeListeners);
    };

    // Until init, only the window: an init without a port is ignored, so the SDK keeps sending hello.
    stop = port.onMessage((data, ports) => {
      const result = hubMessageSchema.safeParse(data);
      if (!result.success || result.data.type !== 'init' || session) return;
      const [hubPort] = ports;
      if (!hubPort) return;
      const message = result.data;
      settings = {
        theme: message.theme ?? deviceTheme(),
        muted: message.muted,
        insets: message.insets ?? NO_INSETS,
      };
      session = hubPort;
      clearInterval(retry);
      clearTimeout(timeout);
      stop();
      hubPort.addEventListener('message', onSessionMessage);
      hubPort.start();
      send({ tohe: true, type: 'ready' });
      // After the handshake, so registering never slows it (O5). A failure is a warning, never an error.
      const documentUrl = globalThis.location?.href;
      if (options.worker !== false && documentUrl) {
        void registerWorker(workerLocation(manifest.entry, documentUrl, options.worker ?? WORKER_FILE));
      }
      resolve({
        seed: message.seed,
        lastSave: message.save,
        locale: message.locale,
        get muted() {
          return settings.muted;
        },
        get theme() {
          return settings.theme;
        },
        get insets() {
          return settings.insets;
        },
        save,
        onPause: listen(pauseListeners),
        onResume: listen(resumeListeners),
        onSettings: (callback) => {
          settingsListeners.add(callback);
          return () => {
            settingsListeners.delete(callback);
          };
        },
        setMuted: (muted) => {
          if (muted === settings.muted) return;
          send({ tohe: true, type: 'sound', muted });
          follow({ ...settings, muted });
        },
        setLocale: (locale) => {
          if (locale !== message.locale) send({ tohe: true, type: 'language', locale });
        },
        invite: () => send({ tohe: true, type: 'invite' }),
        leave: () => send({ tohe: true, type: 'leave' }),
        onBack: (callback) => {
          backListeners.add(callback);
          return () => {
            backListeners.delete(callback);
          };
        },
      });
    });

    retry = setInterval(sendHello, HELLO_INTERVAL_MS);
    timeout = setTimeout(
      () => fail(new GameSdkError('handshake-timeout', `no init from the hub within ${HANDSHAKE_TIMEOUT_MS} ms`)),
      HANDSHAKE_TIMEOUT_MS,
    );
    sendHello();
  });
}
