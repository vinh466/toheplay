// One game session (packet K5a, H5, H8, H11–H14; save sync §7): from `init` until the game's frame is removed.
// - Handshake: the first window `hello` that passes the frame's check and names the game's id and version is
//   answered, once `beforeInit` has settled or `PULL_BEFORE_INIT_MS` has passed, with `init` and a `MessagePort`.
//   Every later message, both ways, goes over the port; later window messages are ignored.
// - Saves: rule 1 (IndexedDB first, no network) and rule 2 (a session writes only over the version it saw), one write
//   at a time (SaveQueue). A save set aside asks for a restart.
// - Watching (H12): the record's version above the one the session expects, the record gone, or another profile on
//   the device asks for a restart (rule 10). The controller decides when it happens.
// - Pause and resume (H13): never before `ready`, never two `pause`s in a row.
// - Settings (ADR-0013): the theme and `muted` go in `init`; after `ready`, each change goes in `settings`, and one
//   that happened between `init` and `ready` is sent right after `ready`.
// - A game may leave and switch the sound; one that holds the whole screen is asked on "back" (ADR-0018). The controller
//   decides what follows.
import {
  BACK_TIMEOUT_MS,
  type ExactHubMessage,
  type ExactInitMessage,
  HANDSHAKE_TIMEOUT_MS,
  type JsonValue,
  type Locale,
  PROTOCOL_VERSION,
  readGameMessage,
  type SaveErrorCode,
  saveSize,
} from '@toheplay/contract';
import type { HubGame } from '../hub-game.ts';
import type { DeviceStore, Watched } from '../store/types.ts';
import type { BeforeInit } from './before-init.ts';
import type { GameFrame } from './game-frame.ts';
import { SaveQueue } from './save-queue.ts';
import { type GameSettings, sameSettings } from './settings.ts';

/** The longest the hub waits for `beforeInit` before it sends `init` (H14). */
export const PULL_BEFORE_INIT_MS = 2_500;

/** What a session tells its controller. */
export type SessionEvent =
  /** `ready` arrived: the game runs. */
  | { readonly type: 'ready' }
  /** No `ready` within `HANDSHAKE_TIMEOUT_MS` of creating the frame (§5). */
  | { readonly type: 'handshake-timeout' }
  /** The frame loaded a second document: the game navigated itself (§6.1). */
  | { readonly type: 'navigated' }
  /** The device's storage failed while starting the session. */
  | { readonly type: 'storage-failed' }
  /** The record or the profile changed underneath, or a save was set aside: restart the game (rule 10). */
  | { readonly type: 'restart' }
  /** The player left from inside the game (ADR-0018). */
  | { readonly type: 'leave' }
  /** The player switched the sound inside the game. */
  | { readonly type: 'sound'; readonly muted: boolean }
  /** The player chose a language inside the game (ADR-0023). */
  | { readonly type: 'language'; readonly locale: Locale }
  /** The player wants to invite a friend to this game (ADR-0024). */
  | { readonly type: 'invite' }
  /** The game answered "back", in time or late. `stay`: it used it itself. */
  | { readonly type: 'backed'; readonly stay: boolean }
  /** The game did not answer "back" within `BACK_TIMEOUT_MS`. */
  | { readonly type: 'back-unanswered' };

export interface SessionOptions {
  readonly game: HubGame;
  readonly profileId: string;
  readonly store: DeviceStore;
  readonly frame: GameFrame;
  readonly beforeInit: BeforeInit;
  /** Whether the page is hidden now. */
  readonly hidden: () => boolean;
  /** The settings now (ADR-0013). Default: light, sound on. */
  readonly settings?: () => GameSettings;
  /** The language now (ADR-0023). Default: English. */
  readonly locale?: () => Locale;
  readonly onEvent: (event: SessionEvent) => void;
  /** A 32-bit unsigned integer per session (§9). Default: `crypto.getRandomValues`. */
  readonly seed?: () => number;
}

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] as number;
}

export class GameSession {
  private port: MessagePort | undefined;
  private helloSeen = false;
  private ready = false;
  private paused = false;
  private ended = false;
  private restartAsked = false;
  /** The settings the game last heard, in `init` or `settings`. */
  private sentSettings: GameSettings | undefined;
  /** The record version this session last saw: the one read for `init`, then each of its own writes (rule 2). */
  private expected = 0;
  /** Whether the record was there, at `init` or in what the watcher reported: only then can it disappear. */
  private recordSeen = false;
  private handshake: ReturnType<typeof setTimeout> | undefined;
  private backs = 0;
  /** The last "back" the game was asked and has not answered. */
  private openBack: string | undefined;
  private backTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly stops: (() => void)[] = [];
  private readonly queue: SaveQueue;
  private readonly canSave: boolean;

  private readonly options: SessionOptions;

  constructor(options: SessionOptions) {
    this.options = options;
    this.canSave = options.game.capabilities.includes('save');
    this.queue = new SaveQueue(
      (data) => this.write(data),
      (requestId, ok) => this.answer(requestId, ok ? undefined : 'storage-failed'),
    );
  }

  /** The version the session expects the record to have. */
  get expectedVersion(): number {
    return this.expected;
  }

  get isReady(): boolean {
    return this.ready;
  }

  /** Starts the handshake clock and the hook, and listens to the frame. Call once, right after creating the frame. */
  start(): void {
    const { frame, game } = this.options;
    this.handshake = setTimeout(() => this.emit({ type: 'handshake-timeout' }), HANDSHAKE_TIMEOUT_MS);
    const hook = this.hookWithin(PULL_BEFORE_INIT_MS);
    this.stops.push(
      frame.onMessage((data) => {
        if (this.ended || this.helloSeen) return;
        const reading = readGameMessage(data, game.saveBytes);
        if (reading.kind !== 'message' || reading.message.type !== 'hello') return;
        const hello = reading.message;
        if (hello.protocol !== PROTOCOL_VERSION || hello.id !== game.id || hello.version !== game.version) return;
        this.helloSeen = true;
        void hook.then(() => this.init());
      }),
      frame.onNavigated(() => this.emit({ type: 'navigated' })),
    );
  }

  /** Pauses the game when the page hides and resumes it when it shows again (H13). */
  setHidden(hidden: boolean): void {
    if (!this.ready || this.ended) return;
    if (hidden && !this.paused) {
      this.paused = true;
      this.post({ tohe: true, type: 'pause' });
    } else if (!hidden && this.paused) {
      this.paused = false;
      this.post({ tohe: true, type: 'resume' });
    }
  }

  /** Tells the game the settings changed (ADR-0013). Before `ready` it waits: `ready` sends what changed since `init`. */
  setSettings(settings: GameSettings): void {
    if (!this.ready || this.ended || this.sentSettings === undefined) return;
    if (sameSettings(settings, this.sentSettings)) return;
    this.sentSettings = settings;
    this.post({ tohe: true, type: 'settings', ...settings });
  }

  /**
   * Asks the game about a "back" (ADR-0018, decision 5): `backed` or `back-unanswered` follows. While one is being asked
   * a second does nothing: its answer is at most a second away. False when there is no running game to ask.
   */
  askBack(): boolean {
    if (!this.ready || this.ended) return false;
    if (this.backTimer !== undefined) return true;
    this.backs += 1;
    this.openBack = String(this.backs);
    this.backTimer = setTimeout(() => {
      this.backTimer = undefined;
      this.emit({ type: 'back-unanswered' });
    }, BACK_TIMEOUT_MS);
    this.post({ tohe: true, type: 'back', requestId: this.openBack });
    return true;
  }

  /** Resolves once every save the game sent so far is stored, or could not be. */
  saved(): Promise<void> {
    return this.queue.drained();
  }

  private currentSettings(): GameSettings {
    return this.options.settings?.() ?? { theme: 'light', muted: false };
  }

  /**
   * Ends the session: closes the port, removes the frame and stops watching. Resolves once the saves it accepted are
   * stored, so the next session reads the record after them. Idempotent.
   */
  end(): Promise<void> {
    if (!this.ended) {
      this.ended = true;
      clearTimeout(this.handshake);
      clearTimeout(this.backTimer);
      for (const stop of this.stops.splice(0)) stop();
      this.port?.close();
      this.options.frame.remove();
    }
    return this.queue.drained();
  }

  /** Resolves after the hook, or after `ms`, whichever is first; a failing hook counts as settled. */
  private hookWithin(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.options
        .beforeInit(this.options.game.id)
        .catch(() => {})
        .then(() => {
          clearTimeout(timer);
          resolve();
        });
    });
  }

  private async init(): Promise<void> {
    if (this.ended) return;
    const { store, profileId, game, frame } = this.options;
    let save: JsonValue | null;
    try {
      const record = await store.record(profileId, game.id);
      this.expected = record?.version ?? 0;
      this.recordSeen = record !== undefined;
      save = record?.data ?? null;
    } catch {
      this.emit({ type: 'storage-failed' });
      return;
    }
    if (this.ended) return;
    const channel = new MessageChannel();
    this.port = channel.port1;
    this.port.addEventListener('message', (event: MessageEvent) => this.onPortMessage(event.data));
    this.port.start();
    const settings = this.currentSettings();
    this.sentSettings = settings;
    const init: ExactInitMessage = {
      tohe: true,
      type: 'init',
      protocol: PROTOCOL_VERSION,
      seed: (this.options.seed ?? randomSeed)(),
      save,
      locale: this.locale(),
      ...settings,
    };
    frame.postInit(init, channel.port2);
    this.stops.push(store.watch(profileId, game.id, (state) => this.onWatched(state)));
  }

  private locale(): Locale {
    return this.options.locale?.() ?? 'en';
  }

  private onPortMessage(data: unknown): void {
    if (this.ended) return;
    const reading = readGameMessage(data, this.options.game.saveBytes);
    if (reading.kind === 'ignore') return;
    if (reading.kind === 'refused') {
      // A game that does not declare `save` hears that first, whatever its data (H11).
      if (this.ready) this.answer(reading.requestId, this.canSave ? reading.error : 'not-declared');
      return;
    }
    const message = reading.message;
    if (message.type === 'ready') {
      if (this.ready) return;
      this.ready = true;
      clearTimeout(this.handshake);
      this.emit({ type: 'ready' });
      this.setSettings(this.currentSettings());
      if (this.options.hidden()) this.setHidden(true);
      return;
    }
    // `hello` after init, and anything else before `ready`, are out of sequence (§5).
    if (!this.ready) return;
    switch (message.type) {
      case 'save':
        if (this.canSave) this.queue.push({ requestId: message.requestId, data: message.data });
        else this.answer(message.requestId, 'not-declared');
        return;
      case 'leave':
        this.emit({ type: 'leave' });
        return;
      case 'sound':
        this.emit({ type: 'sound', muted: message.muted });
        return;
      case 'language':
        if (message.locale !== this.locale()) this.emit({ type: 'language', locale: message.locale });
        return;
      case 'invite':
        this.emit({ type: 'invite' });
        return;
      case 'backed':
        if (message.requestId !== this.openBack) return;
        this.openBack = undefined;
        clearTimeout(this.backTimer);
        this.backTimer = undefined;
        this.emit({ type: 'backed', stay: message.stay });
        return;
    }
  }

  /** Writes one save under rule 2. A save set aside is stored too, and asks for a restart. */
  private async write(data: JsonValue): Promise<void> {
    const { store, profileId, game } = this.options;
    const seen = this.expected;
    let writing: number | undefined;
    try {
      const outcome = await store.writeSave({
        profileId,
        gameId: game.id,
        data,
        bytes: saveSize(data),
        seenVersion: seen,
        // Before the commit, so the watcher never takes the session's own write for a change.
        onWriting: (version) => {
          writing = version;
          this.expected = version;
        },
      });
      if (outcome.kind === 'set-aside') this.requestRestart();
    } catch (error) {
      if (writing !== undefined && this.expected === writing) this.expected = seen;
      throw error;
    }
  }

  private onWatched(state: Watched): void {
    if (this.ended) return;
    // A "no record" that reaches the watcher late, after the session's first write, is not a disappearance.
    const gone = state.recordVersion === undefined && this.recordSeen;
    if (state.recordVersion !== undefined) this.recordSeen = true;
    const newer = (state.recordVersion ?? 0) > this.expected;
    if (gone || newer || state.profileId !== this.options.profileId) this.requestRestart();
  }

  private requestRestart(): void {
    if (this.ended || this.restartAsked) return;
    this.restartAsked = true;
    this.emit({ type: 'restart' });
  }

  private answer(requestId: string, error: SaveErrorCode | undefined): void {
    this.post(
      error === undefined
        ? { tohe: true, type: 'saved', requestId, ok: true }
        : { tohe: true, type: 'saved', requestId, ok: false, error },
    );
  }

  private post(message: ExactHubMessage): void {
    // After `end` the port is closed, and a post on it goes nowhere.
    this.port?.postMessage(message);
  }

  private emit(event: SessionEvent): void {
    if (this.ended) return;
    this.options.onEvent(event);
  }
}
