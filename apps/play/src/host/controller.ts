// Plays one game on its route (packet K5a, H6–H8, H12, H13): takes the device's profile, holds the session lock,
// runs one session at a time in a fresh frame, and restarts the game when its save changes underneath (rule 10).
// It knows no DOM beyond what its dependencies give it, so the unit tests drive it on Node.
import type { HubGame } from '../hub-game.ts';
import type { DeviceStore } from '../store/types.ts';
import type { BeforeInit } from './before-init.ts';
import type { GameFrame } from './game-frame.ts';
import { acquireLock, type HeldLock, type LockManagerLike, sessionLockName } from './lock.ts';
import { GameSession, type SessionEvent } from './session.ts';
import type { SettingsSource } from './settings.ts';

/** Restarts allowed within `RESTART_WINDOW_MS`; one more shows the error view (H6) `[A]`. */
export const MAX_RESTARTS = 3;
export const RESTART_WINDOW_MS = 60_000;
/** How long the "restarted" notice shows (look §5). */
export const NOTICE_MS = 4_000;
/** The longest a player who leaves waits for the last save to be stored; it is stored after that all the same `[A]`. */
export const LEAVE_WAIT_MS = 2_000;

/** What the route shows. */
export type PlayView =
  | { readonly kind: 'starting' }
  /** Another tab holds the session lock; this one waits in its queue (H7). */
  | { readonly kind: 'other-tab' }
  /**
   * The frame is shown. `restarted`: the game was restarted on a changed save (H6), for `NOTICE_MS`. `silent`: it did not
   * answer "back", so the hub shows its bar until it does (ADR-0018). `inviting`: the hub's sheet with an invite is over
   * the game, which is paused (ADR-0024).
   */
  | {
      readonly kind: 'playing';
      readonly ready: boolean;
      readonly restarted: boolean;
      readonly silent: boolean;
      readonly inviting: boolean;
    }
  /** The game navigated its own frame; the session ended (H6). */
  | { readonly kind: 'stopped' }
  /** No `ready` within 10 s (H8). */
  | { readonly kind: 'handshake-failed'; readonly offline: boolean }
  /** Too many restarts, or the device's storage failed. */
  | { readonly kind: 'failed' };

export interface Visibility {
  hidden(): boolean;
  /** Calls `listener` on every change; returns a function that stops it. */
  onChange(listener: () => void): () => void;
}

export interface ControllerOptions {
  readonly game: HubGame;
  readonly store: DeviceStore;
  /** Creates the game's frame and starts loading the game. */
  readonly createFrame: () => GameFrame;
  readonly locks: LockManagerLike | undefined;
  readonly visibility: Visibility;
  readonly online: () => boolean;
  readonly beforeInit: BeforeInit;
  /** The theme and sound setting the game follows (ADR-0013). Default: light, sound on, never changing. */
  readonly settings?: SettingsSource;
  /** Shows the shelf: the player left from inside the game, or by "back", and the last save is stored (ADR-0018). */
  readonly onLeave?: () => void;
  readonly now?: () => number;
  readonly seed?: () => number;
}

export class PlayController {
  private view: PlayView = { kind: 'starting' };
  private readonly listeners = new Set<() => void>();
  private session: GameSession | undefined;
  private lock: HeldLock | undefined;
  private lockProfileId: string | undefined;
  private profileId = '';
  private disposed = false;
  private leaving = false;
  private restartWhenVisible: GameSession | undefined;
  private readonly restarted = new WeakSet<GameSession>();
  private restarts: number[] = [];
  private stopVisibility: () => void = () => {};
  private stopSettings: () => void = () => {};
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly options: ControllerOptions;

  constructor(options: ControllerOptions) {
    this.options = options;
  }

  getView = (): PlayView => this.view;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** How many restarts were counted so far. */
  get restartCount(): number {
    return this.restarts.length;
  }

  get currentSession(): GameSession | undefined {
    return this.session;
  }

  async start(): Promise<void> {
    this.stopVisibility = this.options.visibility.onChange(() => this.onVisibility());
    const settings = this.options.settings;
    if (settings) {
      this.stopSettings = settings.onChange(() => {
        if (!this.disposed) this.session?.setSettings(settings.current());
      });
    }
    try {
      await this.holdLockAndPlay(false);
    } catch {
      this.show({ kind: 'failed' });
    }
  }

  /** "Try again": a new session in a new frame, after the error views. */
  retry(): void {
    if (this.disposed || this.view.kind === 'starting' || this.view.kind === 'other-tab') return;
    this.restarts = [];
    const old = this.session;
    void (old ? old.end() : Promise.resolve()).then(async () => {
      if (this.disposed || this.session !== old) return;
      if (this.lock) this.startSession(false);
      else await this.holdLockAndPlay(false).catch(() => this.show({ kind: 'failed' }));
    });
  }

  /**
   * "Back" while a game holds the whole screen (ADR-0018, decision 5). A running game that answers is asked; when the hub
   * itself speaks, or its bar is already over a silent game, the player leaves.
   */
  back(): void {
    const { view } = this;
    if (view.kind === 'playing' && view.inviting) {
      this.closeInvite();
      return;
    }
    const runs = view.kind === 'playing' && view.ready && !view.silent && !this.hidden();
    if (runs && this.session?.askBack()) return;
    void this.leave();
  }

  /** The sheet with the invite is closed: the game goes on. */
  closeInvite(): void {
    if (this.view.kind !== 'playing' || !this.view.inviting) return;
    this.show({ ...this.view, inviting: false });
    this.onVisibility();
  }

  /** The player left the route: ends the session and releases the lock. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopVisibility();
    this.stopSettings();
    clearTimeout(this.noticeTimer);
    // The lock covers the whole session (save sync §7): release it once the session's saves are stored.
    const lock = this.lock;
    void (this.session?.end() ?? Promise.resolve()).finally(() => lock?.release());
    this.listeners.clear();
  }

  /** The player leaves: `onLeave` follows once the saves sent so far are stored, or after `LEAVE_WAIT_MS`. */
  async leave(): Promise<void> {
    if (this.leaving || this.disposed) return;
    this.leaving = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, LEAVE_WAIT_MS);
    });
    await Promise.race([this.session?.saved(), late]);
    clearTimeout(timer);
    if (!this.disposed) this.options.onLeave?.();
  }

  private async holdLockAndPlay(restarted: boolean): Promise<void> {
    const profile = await this.options.store.ensureProfile();
    if (this.disposed) return;
    this.profileId = profile.id;
    if (this.lockProfileId !== profile.id) {
      this.lock?.release();
      this.lockProfileId = profile.id;
      this.lock = acquireLock(this.options.locks, sessionLockName(profile.id, this.options.game.id), () =>
        this.show({ kind: 'other-tab' }),
      );
      if (!(await this.lock.granted) || this.disposed) return;
    }
    this.startSession(restarted);
  }

  private startSession(restarted: boolean): void {
    const session: GameSession = new GameSession({
      game: this.options.game,
      profileId: this.profileId,
      store: this.options.store,
      frame: this.options.createFrame(),
      beforeInit: this.options.beforeInit,
      hidden: () => this.hidden(),
      ...(this.options.settings ? { settings: () => (this.options.settings as SettingsSource).current() } : {}),
      ...(this.options.settings ? { locale: () => (this.options.settings as SettingsSource).locale() } : {}),
      onEvent: (event) => this.onSessionEvent(session, event),
      ...(this.options.seed ? { seed: this.options.seed } : {}),
    });
    this.session = session;
    this.restartWhenVisible = undefined;
    clearTimeout(this.noticeTimer);
    this.show({ kind: 'playing', ready: false, restarted, silent: false, inviting: false });
    session.start();
  }

  private onSessionEvent(session: GameSession, event: SessionEvent): void {
    if (this.disposed || session !== this.session) return;
    switch (event.type) {
      case 'ready':
        if (this.view.kind !== 'playing') return;
        this.show({ ...this.view, ready: true });
        // The notice shows for NOTICE_MS once the game is there to see (look §5).
        if (this.view.restarted) {
          this.noticeTimer = setTimeout(() => {
            if (session === this.session && this.view.kind === 'playing' && this.view.restarted) {
              this.show({ ...this.view, restarted: false });
            }
          }, NOTICE_MS);
        }
        return;
      case 'handshake-timeout':
        void session.end();
        this.show({ kind: 'handshake-failed', offline: !this.options.online() });
        return;
      case 'navigated':
        void session.end();
        this.show({ kind: 'stopped' });
        return;
      case 'storage-failed':
        void session.end();
        this.show({ kind: 'failed' });
        return;
      case 'restart':
        this.requestRestart(session);
        return;
      case 'leave':
        void this.leave();
        return;
      case 'sound':
        this.options.settings?.setMuted(event.muted);
        return;
      case 'language':
        this.options.settings?.setLocale(event.locale);
        void this.openAgain(session);
        return;
      case 'invite':
        if (this.view.kind !== 'playing' || this.hidden()) return;
        this.show({ ...this.view, inviting: true });
        this.onVisibility();
        return;
      case 'backed':
        if (!event.stay) void this.leave();
        else this.showSilent(false);
        return;
      case 'back-unanswered':
        this.showSilent(true);
        return;
    }
  }

  private showSilent(silent: boolean): void {
    if (this.view.kind === 'playing' && this.view.silent !== silent) this.show({ ...this.view, silent });
  }

  /** Rule 10. Idempotent per session; a hidden page restarts when it is visible again. */
  private requestRestart(session: GameSession): void {
    if (this.restarted.has(session)) return;
    this.restarted.add(session);
    if (this.hidden()) {
      this.restartWhenVisible = session;
      return;
    }
    void this.restart(session);
  }

  private async restart(session: GameSession): Promise<void> {
    const now = (this.options.now ?? Date.now)();
    this.restarts = this.restarts.filter((at) => now - at < RESTART_WINDOW_MS);
    if (this.restarts.length >= MAX_RESTARTS) {
      await session.end();
      if (!this.disposed && session === this.session) this.show({ kind: 'failed' });
      return;
    }
    this.restarts.push(now);
    await session.end();
    if (this.disposed || session !== this.session) return;
    try {
      await this.holdLockAndPlay(true);
    } catch {
      this.show({ kind: 'failed' });
    }
  }

  /** The game in another language: a new frame from the last save, which is no fault and is not counted as one. */
  private async openAgain(session: GameSession): Promise<void> {
    if (this.restarted.has(session)) return;
    this.restarted.add(session);
    await session.end();
    if (this.disposed || session !== this.session) return;
    try {
      await this.holdLockAndPlay(false);
    } catch {
      this.show({ kind: 'failed' });
    }
  }

  /** Whether the game is out of the player's hands: the page is hidden, or the hub's own sheet is over the game. */
  private hidden(): boolean {
    return this.options.visibility.hidden() || (this.view.kind === 'playing' && this.view.inviting);
  }

  private onVisibility(): void {
    if (this.disposed) return;
    const hidden = this.hidden();
    const session = this.session;
    if (!session) return;
    if (!hidden && this.restartWhenVisible === session) {
      this.restartWhenVisible = undefined;
      void this.restart(session);
      return;
    }
    session.setHidden(hidden);
  }

  private show(view: PlayView): void {
    if (this.disposed) return;
    this.view = view;
    for (const listener of [...this.listeners]) listener();
  }
}
