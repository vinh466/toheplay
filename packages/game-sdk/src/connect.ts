import {
  type GameManifestInput,
  HANDSHAKE_TIMEOUT_MS,
  type HelloMessage,
  hubMessageSchema,
  inspectSaveData,
  type JsonValue,
  type Locale,
  manifestSchema,
  PROTOCOL_VERSION,
  SAVE_ERROR_CODES,
  type SaveErrorCode,
} from '@toheplay/contract';
import { GameSdkError } from './errors.ts';
import { browserPort, type Port } from './port.ts';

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
}

/** A game's session with the hub, after the handshake. */
export interface Session {
  /** The seed for all of the game's randomness: a 32-bit unsigned integer. */
  readonly seed: number;
  /** The last save of this game, possibly from an earlier version, or `null` when there is none. */
  readonly lastSave: JsonValue | null;
  readonly locale: Locale;
  readonly muted: boolean;
  /** Saves `data`. Resolves when the hub has stored it; rejects with a `GameSdkError`, never throws. */
  save(data: JsonValue): Promise<void>;
  /** Calls `callback` on every `pause`; returns a function that stops it. */
  onPause(callback: () => void): () => void;
  /** Calls `callback` on every `resume`; returns a function that stops it. */
  onResume(callback: () => void): () => void;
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
 * Connects to the hub: sends `hello` until `init` arrives, answers `ready`, and resolves with the session. Rejects with
 * `handshake-timeout` after 10 s. Register `onPause` and `onResume` right after `await connect()`, before any other
 * `await`, and no `pause` is missed. Spec: docs/architecture/contracts/game-contract.md §5.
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
  const pending = new Map<string, { resolve: () => void; reject: (error: GameSdkError) => void }>();
  const pauseListeners = new Set<() => void>();
  const resumeListeners = new Set<() => void>();
  let lastRequest = 0;
  let connected = false;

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
      pending.set(requestId, { resolve, reject });
      try {
        port.post({ tohe: true, type: 'save', requestId, data });
      } catch (error) {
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

    stop = port.onMessage((data) => {
      const result = hubMessageSchema.safeParse(data);
      if (!result.success) return;
      const message = result.data;
      if (message.type === 'init') {
        if (connected) return;
        connected = true;
        clearInterval(retry);
        clearTimeout(timeout);
        port.post({ tohe: true, type: 'ready' });
        resolve({
          seed: message.seed,
          lastSave: message.save,
          locale: message.locale,
          muted: message.muted,
          save,
          onPause: listen(pauseListeners),
          onResume: listen(resumeListeners),
        });
        return;
      }
      if (!connected) return;
      if (message.type === 'saved') {
        const request = pending.get(message.requestId);
        if (!request) return;
        pending.delete(message.requestId);
        if (message.ok) request.resolve();
        else {
          const code = isSaveErrorCode(message.error) ? message.error : 'save-failed';
          request.reject(new GameSdkError(code, `the hub refused the save: ${message.error}`));
        }
        return;
      }
      notify(message.type === 'pause' ? pauseListeners : resumeListeners);
    });

    retry = setInterval(sendHello, HELLO_INTERVAL_MS);
    timeout = setTimeout(
      () => fail(new GameSdkError('handshake-timeout', `no init from the hub within ${HANDSHAKE_TIMEOUT_MS} ms`)),
      HANDSHAKE_TIMEOUT_MS,
    );
    sendHello();
  });
}
