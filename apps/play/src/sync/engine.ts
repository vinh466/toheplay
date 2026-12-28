// The sync engine (packet K5b, B1 and B4 to B9; save sync §7, rules 4 to 9 and 11 to 13). It makes every server call
// about saves, never in the play path: the hub answers a game's save once it is in IndexedDB (rule 1), and the engine
// learns of it by watching the `unpushed` records, from every tab. It knows no DOM: the runtime (runtime.ts) feeds it
// the page's events, and the unit tests drive it with a fake API, the in-memory store and fake timers.
import type { ApiClient, Failure, OperationKey, Result } from '@toheplay/api-client';
import { pushBody } from '@toheplay/api-client';
import type { JsonValue } from '@toheplay/contract';
import type { LockManagerLike } from '../host/lock.ts';
import { PULL_BEFORE_INIT_MS } from '../host/session.ts';
import type { SaveRecord, SyncStore } from '../store/types.ts';
import { pushLockName, SYNC_LOCK, withLock } from './locks.ts';
import {
  BACKOFF_CAP_MS,
  backoffDelay,
  bodyBytes,
  DEFAULT_RETRY_AFTER_MS,
  KEEPALIVE_BUDGET_BYTES,
  PUSH_SPACING_MS,
} from './numbers.ts';
import {
  applyAnswer,
  applyPushed,
  type ServerSave,
  switchProfile,
  takeServerSave,
  writePulled,
} from './transactions.ts';

/** The API calls the engine makes. */
export type SyncApi = Pick<ApiClient, 'getMe' | 'listSaves' | 'getSave' | 'pushSave'>;

export interface EngineOptions {
  readonly store: SyncStore;
  readonly api: SyncApi;
  readonly locks: LockManagerLike | undefined;
  /** `navigator.onLine`. */
  readonly online: () => boolean;
  /** The version of a game this hub build frames, for rule 13 (`notFoundVersion`). */
  readonly gameVersion: (gameId: string) => string | undefined;
  readonly now?: () => number;
  /** In [0, 1): the back-off's jitter. */
  readonly random?: () => number;
  readonly log?: Pick<Console, 'error' | 'warn'>;
}

/** How a push starts: the normal path, or a flush when the page hides (rule 5). */
interface PushMode {
  /** Ignore rule 4's spacing. */
  readonly flush: boolean;
  readonly keepalive: boolean;
}

const NORMAL: PushMode = { flush: false, keepalive: false };
const HIDDEN_FLUSH: PushMode = { flush: true, keepalive: true };

/** The engine's memory of one game of the profile. */
interface Lane {
  timer: ReturnType<typeof setTimeout> | undefined;
  /** The push running now, under its lock. */
  running: Promise<void> | undefined;
  /** Failures in a row that back off (`5xx`, network errors, timeouts). */
  failures: number;
  /** No push starts before this, for the back-off (ms since the epoch). An `online` event ends it. */
  backoffUntil: number;
  /** No push starts before this, after a `403` (B8): a configuration fault that `online` does not cure. */
  forbiddenUntil: number;
  /** Rule 8: the server said it has no save, so the next push goes with a `null` base, whatever the record's base. */
  nullBaseNext: boolean;
  /** Rule 13: this page life's one retry of a game the server did not know is spent. */
  notFoundTried: boolean;
  /** The `version` of a push whose request has left and not come back (pagehide skips it). */
  sending: number | undefined;
}

function isSave(value: unknown): value is JsonValue {
  return value !== undefined && value !== null;
}

/** What a request answers when the device stopped holding its profile while it waited for `tohe-sync`. */
const STOPPED: Failure = { ok: false, status: 0, error: 'stopped', retryAfter: undefined, body: undefined };

/** One background pull pass (B5): the games it will fetch, once the list is in, and each fetch once started. */
interface PullPass {
  readonly profileId: string;
  /** The games whose server revision is above the record's base; `undefined` when the list failed. */
  readonly needed: Promise<Set<string> | undefined>;
  readonly fetches: Map<string, Promise<void>>;
  readonly done: Promise<void>;
}

export class SyncEngine {
  private profileId: string | undefined;
  private readonly lanes = new Map<string, Lane>();
  /** The profile's unpushed records, by game, as of the last change any tab made: what `pagehide` sends from. */
  private readonly waiting = new Map<string, SaveRecord>();
  private stopWatching: (() => void) | undefined;
  /** Bytes of this page's `keepalive` bodies still in flight (rule 5). */
  private keepaliveBytes = 0;
  private forbiddenLogged = false;
  /** No push of the profile starts before this: a `429`'s `Retry-After`, since the server limits the profile (§5). */
  private retryAfterUntil = 0;
  /** The pull pass running in this page, if any: one at a time. */
  private pass: PullPass | undefined;
  /** Each save fetch in flight, by game, so a pull and the pull before play share one request (B5). */
  private readonly fetching = new Map<string, Promise<void>>();
  private readonly options: EngineOptions;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly log: Pick<Console, 'error' | 'warn'>;

  constructor(options: EngineOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.log = options.log ?? console;
  }

  /** The profile the engine syncs, or `undefined` while stopped. */
  get profile(): string | undefined {
    return this.profileId;
  }

  /** Bytes of `keepalive` bodies in flight now. */
  get keepaliveInFlight(): number {
    return this.keepaliveBytes;
  }

  /**
   * Starts syncing the profile the device holds on the server (rule 3): watches its unpushed records, pushes them, and
   * pulls. Idempotent for the same profile; another profile stops the old one first.
   */
  start(profileId: string): void {
    if (this.profileId === profileId) return;
    this.stop();
    this.profileId = profileId;
    this.stopWatching = this.options.store.watchUnpushed((records) => this.onUnpushed(profileId, records));
    void this.pull();
  }

  /** Stops every timer and watcher. A push already sent still lands. */
  stop(): void {
    this.stopWatching?.();
    this.stopWatching = undefined;
    for (const lane of this.lanes.values()) clearTimeout(lane.timer);
    this.lanes.clear();
    this.waiting.clear();
    this.retryAfterUntil = 0;
    this.pass = undefined;
    this.fetching.clear();
    this.profileId = undefined;
  }

  /** `online`: back-offs end at once; a `Retry-After`, a `403`'s wait and rule 4's spacing still hold (B7). A pull. */
  onOnline(): void {
    for (const lane of this.lanes.values()) lane.backoffUntil = 0;
    this.scheduleAll();
    void this.pull();
  }

  /** The page became visible: a pull (B5). */
  onVisible(): void {
    void this.pull();
  }

  /** The page became hidden: every waiting save goes now, with `keepalive`, ignoring the spacing (rule 5). */
  onHidden(): void {
    if (!this.profileId || !this.options.online()) return;
    for (const [gameId, record] of this.waiting) {
      const lane = this.lane(gameId);
      if (lane.running || this.waitingOut(lane)) continue;
      // `pagehide` often follows at once, before this push's transaction: it must not send the same version again.
      const version = record.inFlight?.version ?? record.version;
      lane.sending = version;
      void this.push(gameId, HIDDEN_FLUSH).finally(() => {
        if (lane.sending === version) lane.sending = undefined;
      });
    }
  }

  /** A flush skips only the spacing: a back-off, a `403`'s wait or a `Retry-After` still holds (rule 11). */
  private waitingOut(lane: Lane): boolean {
    return this.now() < this.notBefore(lane);
  }

  /** The earliest a push of the lane may start, the spacing aside. */
  private notBefore(lane: Lane): number {
    return Math.max(lane.backoffUntil, lane.forbiddenUntil, this.retryAfterUntil);
  }

  /**
   * Every request the engine makes holds `tohe-sync` shared, so a redemption (exclusive) runs alone on the device
   * (review round 2, M2). Once granted, a request for a profile the device no longer holds is not sent.
   */
  private guarded<K extends OperationKey>(profileId: string, call: () => Promise<Result<K>>): Promise<Result<K>> {
    return withLock(
      this.options.locks,
      SYNC_LOCK,
      async () => {
        const held = await this.options.store.profile();
        if (held?.id !== profileId || held.server !== 'created') return STOPPED;
        return call();
      },
      'shared',
    );
  }

  /**
   * `pagehide`: the page may be frozen before IndexedDB or a lock answers, so each waiting save goes from the memory
   * copy, with `keepalive`, unlocked, skipping a game whose push is running (B4). `pushedAt` is written after, best
   * effort.
   */
  onPageHide(): void {
    const profileId = this.profileId;
    if (!profileId || !this.options.online()) return;
    for (const [gameId, record] of this.waiting) {
      const lane = this.lane(gameId);
      // A push under its lock is about to send, or is sending: it goes on its own.
      if (lane.running || !this.pushable(record, lane) || this.waitingOut(lane)) continue;
      const version = record.inFlight?.version ?? record.version;
      if (lane.sending === version) continue;
      const body = record.inFlight?.body ?? pushBody(lane.nullBaseNext ? null : record.base, record.data);
      const bytes = bodyBytes(body);
      if (this.keepaliveBytes + bytes > KEEPALIVE_BUDGET_BYTES) continue;
      this.keepaliveBytes += bytes;
      lane.sending = version;
      void this.options.api.pushSave(profileId, gameId, body, { keepalive: true }).finally(() => {
        this.keepaliveBytes -= bytes;
        if (lane.sending === version) lane.sending = undefined;
      });
      const startedAt = this.now();
      void this.options.store
        .transaction(async (tx) => {
          const current = await tx.record(profileId, gameId);
          if (current) await tx.put({ ...current, pushedAt: startedAt });
        })
        .catch(() => {});
    }
  }

  /**
   * K5a's `beforeInit` (rule 6; B5): pulls this one game, or pushes it first when it is unpushed with a `null` base, so
   * rule 8 can resolve before `init`. Stops waiting at `PULL_BEFORE_INIT_MS` but aborts nothing: what is still running
   * lands later, and the hub restarts the game if the record changed (rule 10).
   */
  beforeInit(gameId: string): Promise<void> {
    if (!this.options.online()) return Promise.resolve();
    const work = this.started()
      .then((profileId) => (profileId ? this.prepare(profileId, gameId) : undefined))
      .catch((error: unknown) => {
        this.log.warn('play: the pull before play failed', error);
      });
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, PULL_BEFORE_INIT_MS);
      void work.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  /** The profile the engine syncs; started from the store when a game asks before the profile watcher has. */
  private async started(): Promise<string | undefined> {
    if (this.profileId) return this.profileId;
    const profile = await this.options.store.profile();
    if (profile?.server === 'created') this.start(profile.id);
    return this.profileId;
  }

  /**
   * The background pull (rule 9; B5): lists the profile's saves and fetches each game whose server revision is above
   * the record's `base`. Unpushed records are pushed instead. One pass at a time in the page; each request holds
   * `tohe-sync` shared.
   */
  pull(): Promise<void> {
    const profileId = this.profileId;
    if (!profileId || !this.options.online()) return Promise.resolve();
    if (this.pass?.profileId === profileId) return this.pass.done;
    let settle: (games: Set<string> | undefined) => void = () => {};
    const needed = new Promise<Set<string> | undefined>((resolve) => {
      settle = resolve;
    });
    const fetches = new Map<string, Promise<void>>();
    const run = async () => {
      const list = await this.guarded(profileId, () => this.options.api.listSaves(profileId));
      if (!list.ok) {
        settle(undefined);
        // The list checks only the profile: a 404 means the device may no longer hold it (identity §4.4, step 3).
        if (list.status === 404) await this.checkHeld(profileId);
        return;
      }
      const games = new Set<string>();
      for (const summary of list.body.saves) {
        const record = await this.options.store.record(profileId, summary.gameId);
        if (record?.unpushed === 1) this.schedule(summary.gameId);
        else if (summary.revision > (record?.base ?? 0)) games.add(summary.gameId);
      }
      settle(games);
      for (const gameId of games) {
        if (this.profileId !== profileId) return;
        await this.fetchIn(pass, gameId);
      }
    };
    const done = run()
      .catch((error: unknown) => {
        settle(undefined);
        this.log.warn('play: the pull failed', error);
      })
      .finally(() => {
        if (this.pass === pass) this.pass = undefined;
      });
    const pass: PullPass = { profileId, needed, fetches, done };
    this.pass = pass;
    return done;
  }

  /** A game's fetch within a pass, started once: the pass and the pull before play share it. */
  private fetchIn(pass: PullPass, gameId: string): Promise<void> {
    let fetch = pass.fetches.get(gameId);
    if (!fetch) {
      fetch = this.fetchAndWrite(pass.profileId, gameId);
      pass.fetches.set(gameId, fetch);
    }
    return fetch;
  }

  private async prepare(profileId: string, gameId: string): Promise<void> {
    const record = await this.options.store.record(profileId, gameId);
    if (record?.unpushed === 1) {
      // A pull never overwrites an unpushed record (rule 9). With a null base, rule 8 may replace it: push it now.
      if (record.base === null) await this.push(gameId, NORMAL);
      return;
    }
    // One request before a game (B5): a pull pass already running answers for this game too.
    const pass = this.pass;
    if (pass?.profileId === profileId) {
      const games = await pass.needed;
      if (games) {
        if (games.has(gameId)) await this.fetchIn(pass, gameId);
        return;
      }
    }
    await this.fetchAndWrite(profileId, gameId);
  }

  /** Fetches one save and writes it by rule 9; a fetch of the game already in flight is joined. */
  private fetchAndWrite(profileId: string, gameId: string): Promise<void> {
    const running = this.fetching.get(gameId);
    if (running) return running;
    const fetch = this.fetchOnce(profileId, gameId).finally(() => {
      if (this.fetching.get(gameId) === fetch) this.fetching.delete(gameId);
    });
    this.fetching.set(gameId, fetch);
    return fetch;
  }

  /** A `404` means nothing to take (save sync §3). */
  private async fetchOnce(profileId: string, gameId: string): Promise<void> {
    const got = await this.guarded(profileId, () => this.options.api.getSave(profileId, gameId));
    if (!got.ok || !isSave(got.body.data)) return;
    const save = this.fromServer(got.body, got.body.data);
    const written = await this.options.store.transaction((tx) => writePulled(tx, profileId, gameId, save));
    if (!written) this.schedule(gameId);
  }

  /** The server's time, never later than the device's own: a save is not from the future. */
  private fromServer(body: { revision: number; updatedAt: string }, data: JsonValue): ServerSave {
    const now = this.now();
    const at = Date.parse(body.updatedAt);
    return { revision: body.revision, data, updatedAt: Number.isNaN(at) ? now : Math.min(at, now) };
  }

  private lane(gameId: string): Lane {
    let lane = this.lanes.get(gameId);
    if (!lane) {
      lane = {
        timer: undefined,
        running: undefined,
        failures: 0,
        backoffUntil: 0,
        forbiddenUntil: 0,
        nullBaseNext: false,
        notFoundTried: false,
        sending: undefined,
      };
      this.lanes.set(gameId, lane);
    }
    return lane;
  }

  private onUnpushed(profileId: string, records: SaveRecord[]): void {
    if (this.profileId !== profileId) return;
    const mine = records.filter((record) => record.profileId === profileId);
    const games = new Set(mine.map((record) => record.gameId));
    for (const gameId of [...this.waiting.keys()]) if (!games.has(gameId)) this.waiting.delete(gameId);
    for (const record of mine) this.waiting.set(record.gameId, record);
    this.scheduleAll();
  }

  /** Remembers the record as committed, for `pagehide`. */
  private remember(record: SaveRecord | undefined): void {
    if (!record || record.profileId !== this.profileId) return;
    if (record.unpushed === 1) this.waiting.set(record.gameId, record);
    else this.waiting.delete(record.gameId);
  }

  private scheduleAll(): void {
    for (const gameId of this.waiting.keys()) this.schedule(gameId);
  }

  /** Whether the record may be pushed now: rules 12 and 13 hold some back. */
  private pushable(record: SaveRecord, lane: Lane): boolean {
    if (record.unpushed !== 1) return false;
    // A body that got no usable answer is retried first, whatever came after (rule 11).
    if (record.inFlight) return true;
    if (record.refusedVersion !== undefined && record.version <= record.refusedVersion) return false;
    if (record.notFoundVersion !== undefined) {
      // One more push at the next app start, or when the hub frames another version of the game (rule 13).
      // A game this build does not frame counts as version '' on both sides, as `onNotFound` stores it (round 2, L1).
      const version = this.options.gameVersion(record.gameId) ?? '';
      return version !== record.notFoundVersion || !lane.notFoundTried;
    }
    return true;
  }

  /** Sets the lane's timer for the next push start, if there is a save to push. */
  private schedule(gameId: string): void {
    if (!this.profileId) return;
    const lane = this.lane(gameId);
    if (lane.running) return;
    clearTimeout(lane.timer);
    lane.timer = undefined;
    const record = this.waiting.get(gameId);
    if (!record || !this.pushable(record, lane)) return;
    // Offline, the `online` event schedules again.
    if (!this.options.online()) return;
    const due = Math.max((record.pushedAt ?? Number.NEGATIVE_INFINITY) + PUSH_SPACING_MS, this.notBefore(lane));
    const delay = due - this.now();
    if (delay <= 0) {
      // Due now: no timer, so nothing waits behind another macrotask (a push already running is joined).
      queueMicrotask(() => {
        if (this.lanes.get(gameId) === lane) void this.push(gameId, NORMAL);
      });
      return;
    }
    lane.timer = setTimeout(() => {
      lane.timer = undefined;
      void this.push(gameId, NORMAL);
    }, delay);
  }

  /** One push of the game, under its lock; resolves once its answer is applied. A push already running is joined. */
  private push(gameId: string, mode: PushMode): Promise<void> {
    const profileId = this.profileId;
    if (!profileId) return Promise.resolve();
    const lane = this.lane(gameId);
    if (lane.running) return lane.running;
    clearTimeout(lane.timer);
    lane.timer = undefined;
    const running = withLock(this.options.locks, pushLockName(profileId, gameId), () =>
      this.pushUnderLock(profileId, gameId, lane, mode),
    )
      .catch((error: unknown) => {
        this.log.warn('play: a push failed', error);
        this.fail(lane);
      })
      .finally(() => {
        if (lane.running === running) lane.running = undefined;
        if (this.lanes.get(gameId) === lane) this.schedule(gameId);
      });
    lane.running = running;
    return running;
  }

  private async pushUnderLock(profileId: string, gameId: string, lane: Lane, mode: PushMode): Promise<void> {
    if (this.profileId !== profileId) return;
    const { store, api } = this.options;
    // One transaction reads data, base and version, writes pushedAt, and keeps the exact body it will send (B6, B7).
    const begun = await store.transaction(async (tx) => {
      const record = await tx.record(profileId, gameId);
      const skip = { record, send: undefined };
      if (!record || !this.pushable(record, lane)) return skip;
      const now = this.now();
      if (!mode.flush && record.pushedAt !== undefined && now < record.pushedAt + PUSH_SPACING_MS) return skip;
      const inFlight = record.inFlight ?? {
        body: pushBody(lane.nullBaseNext ? null : record.base, record.data),
        version: record.version,
      };
      const bytes = bodyBytes(inFlight.body);
      // A flush goes only when this body and every keepalive body in flight fit in 64 KiB (rule 5).
      if (mode.keepalive && this.keepaliveBytes + bytes > KEEPALIVE_BUDGET_BYTES) return skip;
      const next: SaveRecord = { ...record, pushedAt: now, inFlight };
      await tx.put(next);
      return { record: next, send: { inFlight, bytes, notFoundRetry: record.notFoundVersion !== undefined } };
    });
    // What the transaction read is the truth now: a stale memory would set a timer that finds nothing, again and again.
    if (begun.record) this.remember(begun.record);
    else this.waiting.delete(gameId);
    const send = begun.send;
    if (!send) return;
    if (send.notFoundRetry) lane.notFoundTried = true;
    const { body, version } = send.inFlight;

    lane.sending = version;
    if (mode.keepalive) this.keepaliveBytes += send.bytes;
    let answer: Awaited<ReturnType<SyncApi['pushSave']>>;
    try {
      answer = await this.guarded(profileId, () =>
        api.pushSave(profileId, gameId, body, mode.keepalive ? { keepalive: true } : {}),
      );
    } finally {
      if (mode.keepalive) this.keepaliveBytes -= send.bytes;
      if (lane.sending === version) lane.sending = undefined;
    }
    if (this.profileId !== profileId) return;

    if (answer.ok) {
      // Rule 7, and §4's replay of a lost answer.
      lane.failures = 0;
      lane.backoffUntil = 0;
      lane.nullBaseNext = false;
      const revision = answer.body.revision;
      this.remember(await store.transaction((tx) => applyPushed(tx, profileId, gameId, version, revision)));
      return;
    }
    switch (answer.status) {
      case 409:
        lane.failures = 0;
        await this.onConflict(profileId, gameId, lane, answer.body);
        return;
      case 400:
      case 413:
        // Rule 12: resending this save cannot succeed; push again only once the game saves something new.
        lane.failures = 0;
        this.remember(
          await store.transaction((tx) =>
            applyAnswer(tx, profileId, gameId, (record) => ({ ...record, refusedVersion: version })),
          ),
        );
        return;
      case 404:
        lane.failures = 0;
        this.remember(await store.transaction((tx) => applyAnswer(tx, profileId, gameId)));
        await this.onNotFound(profileId, gameId, lane);
        return;
      case 429:
        // At least Retry-After (rule 11). The body stays in flight: a 429 is no answer to it.
        // The limit is the profile's (save sync §5), so every game of the profile waits.
        this.retryAfterUntil = Math.max(
          this.retryAfterUntil,
          this.now() + (answer.retryAfter !== undefined ? answer.retryAfter * 1000 : DEFAULT_RETRY_AFTER_MS),
        );
        this.scheduleAll();
        return;
      case 403:
        // A configuration fault (the origin): said once, then the longest back-off (B8).
        if (!this.forbiddenLogged) {
          this.forbiddenLogged = true;
          this.log.error('play: the API refused a push with 403: check TOHE_PLAYERS_ORIGIN against this origin');
        }
        lane.forbiddenUntil = this.now() + BACKOFF_CAP_MS;
        return;
      default:
        // 5xx, network errors and timeouts: the same body later (rule 11).
        this.fail(lane);
    }
  }

  private fail(lane: Lane): void {
    lane.failures++;
    lane.backoffUntil = this.now() + backoffDelay(lane.failures, this.random);
  }

  /** Rule 8: what a `409` does depends on the record's `base`, not on the base the push sent. */
  private async onConflict(profileId: string, gameId: string, lane: Lane, body: unknown): Promise<void> {
    const { store, api } = this.options;
    const revision = (body as { revision?: unknown } | undefined)?.revision;
    const serverRevision = typeof revision === 'number' && Number.isSafeInteger(revision) ? revision : null;
    lane.nullBaseNext = false;
    // A number base: the save descends from a server revision, so the device wins on the 409's revision.
    const record = await store.transaction((tx) =>
      applyAnswer(tx, profileId, gameId, (current) =>
        current.base !== null && serverRevision !== null ? { ...current, base: serverRevision } : current,
      ),
    );
    this.remember(record);
    if (!record) return;
    if (record.base !== null) {
      // With `revision: null` the server has no save: push again with a null base, keeping the record's base, so a
      // further 409 still lands here.
      if (serverRevision === null) lane.nullBaseNext = true;
      return;
    }
    // A null base: the device lost its copy and started over. Still under the push lock, take the server's save.
    const got = await this.guarded(profileId, () => api.getSave(profileId, gameId));
    if (!got.ok) {
      // 404: the server's save is gone; the next push goes with the record's null base. Anything else: back off.
      if (got.status !== 404) this.fail(lane);
      return;
    }
    if (!isSave(got.body.data)) return;
    const save = this.fromServer(got.body, got.body.data);
    this.remember(await store.transaction((tx) => takeServerSave(tx, profileId, gameId, save)));
  }

  /**
   * Rule 13: the device may not push this profile or game. Asks identity which profile the device holds; one it no
   * longer holds is switched out (B12, with no profile after), otherwise the game is unknown to the server.
   */
  private async onNotFound(profileId: string, gameId: string, lane: Lane): Promise<void> {
    lane.notFoundTried = true;
    if (await this.checkHeld(profileId)) {
      const version = this.options.gameVersion(gameId) ?? '';
      this.remember(
        await this.options.store.transaction((tx) =>
          applyAnswer(tx, profileId, gameId, (record) => ({ ...record, notFoundVersion: version })),
        ),
      );
    }
  }

  /**
   * `getMe` (identity §4.2): whether the device still holds the profile. When it holds none or another, the device
   * sets the profile's unpushed saves aside and drops it (B8, B12), and the hub shows `/play/join`. A failed `getMe`
   * counts as held: nothing is set aside on a guess.
   */
  private async checkHeld(profileId: string): Promise<boolean> {
    const me = await this.guarded(profileId, () => this.options.api.getMe());
    const lost = (me.ok && me.body.profileId !== profileId) || (!me.ok && me.status === 404);
    if (!lost) return true;
    await this.options.store.transaction(async (tx) => {
      if ((await tx.profile())?.id === profileId) await switchProfile(tx, undefined);
    });
    if (this.profileId === profileId) this.stop();
    return false;
  }
}
