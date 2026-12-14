// The per-module outbox and its in-process dispatcher (ADR-0002 rule 1; packet K8, decision I2).
//
// A module that emits events owns an outbox table in its schema, `tohe_<module>.outbox` (ADR-0011; `schemaName` of
// schemas.ts), and writes an event into it in the same transaction as the change, through `emit`. Events are named
// after the module, never its schema: '<module>.<event>'. The dispatcher, in the API process (one replica, ADR-0002
// rule 6), claims due rows with `FOR UPDATE SKIP LOCKED` and calls the in-process subscribers.
//
// - One row per (event, subscriber): delivery is tracked per subscriber, so one failing subscriber never re-runs the
//   others. The subscribers of an event type are those registered when it is emitted.
// - At least once: a row is claimed by moving its `next_attempt_at` to the back-off time and counting the attempt,
//   then handled, then marked processed. A crash between the handler and the mark delivers it again once the back-off
//   has passed, so handlers are idempotent (the `eventId` is the same on every delivery).
// - A failing delivery backs off exponentially and stops after OUTBOX_MAX_ATTEMPTS, with an `error` log naming the
//   event id and the subscriber `[A]`. The row stays, with `failed_at` and `last_error`, for an operator.
// - Processed rows are deleted after OUTBOX_RETENTION_DAYS by the job `platform.outbox-cleanup` `[A]`.
//
// The table a module copies into its own migrations, with its own schema name (a merged migration is never edited,
// so the shape is copied, not imported):
//
//   create table tohe_<module>.outbox (
//     id bigint generated always as identity primary key,
//     event_id uuid not null,
//     type text not null,                 -- '<module>.<event>', e.g. 'identity.profile_deleted'
//     payload jsonb not null,
//     subscriber text not null,
//     created_at timestamptz not null,
//     attempts integer not null default 0,
//     next_attempt_at timestamptz not null,
//     processed_at timestamptz,
//     failed_at timestamptz,
//     last_error text,
//     unique (event_id, subscriber)
//   );
//   create index outbox_due on tohe_<module>.outbox (next_attempt_at) where processed_at is null and failed_at is null;
//   create index outbox_processed on tohe_<module>.outbox (processed_at) where processed_at is not null;
import { randomUUID } from 'node:crypto';
import { type QueryExecutorProvider, sql } from 'kysely';
import { type Clock, systemClock } from './clock.ts';
import type { Database } from './db.ts';
import type { ScheduledQueue } from './jobs.ts';
import type { Logger } from './logger.ts';
import { schemaName } from './schemas.ts';

export const OUTBOX_POLL_INTERVAL_MS = 1_000;
export const OUTBOX_BATCH_SIZE = 50;
export const OUTBOX_MAX_ATTEMPTS = 10;
export const OUTBOX_RETENTION_DAYS = 7;
// Back-off after attempt n (1-based): 30 s · 2^(n-1), at most 1 h. The first value is also the lease of a claimed row,
// so it must stay well above any handler's running time.
const BACKOFF_BASE_MS = 30_000;
const BACKOFF_MAX_MS = 60 * 60_000;
// A handler that has not settled after this counts as a failed attempt. It stays below the first lease (BACKOFF_BASE_MS),
// so a slow handler never runs twice at once. The timed-out call is not cancelled: handlers are idempotent.
export const OUTBOX_HANDLER_TIMEOUT_MS = 20_000;
// stop() waits at most this for the pass in progress; a row it leaves claimed comes back after its back-off.
export const OUTBOX_STOP_TIMEOUT_MS = 5_000;

// A Kysely transaction of any schema binding. A root Kysely has `isTransaction: boolean`, so it does not fit: an
// event can only be written inside the transaction of its change.
export type OutboxTransaction = QueryExecutorProvider & { readonly isTransaction: true };

export interface OutboxOptions {
  readonly handlerTimeoutMs?: number;
  readonly stopTimeoutMs?: number;
}
const LAST_ERROR_MAX_LENGTH = 1_000;

// The daily clean-up of processed rows, at 03:45 UTC; its handler is `cleanup()`.
export const OUTBOX_CLEANUP_QUEUE = 'platform.outbox-cleanup';
export const outboxQueues: readonly ScheduledQueue[] = [{ name: OUTBOX_CLEANUP_QUEUE, cron: '45 3 * * *' }];

export function outboxBackoffMs(attempt: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(attempt - 1, 0), BACKOFF_MAX_MS);
}

// An event as a module emits it. `type` is '<module>.<name>'; the module is the emitting one.
export interface OutboxEvent {
  readonly type: string;
  readonly payload: unknown;
}

export interface DeliveredEvent<E extends OutboxEvent = OutboxEvent> {
  readonly eventId: string;
  readonly type: E['type'];
  readonly payload: E['payload'];
  // 1 on the first delivery to this subscriber.
  readonly attempt: number;
}

export type EventHandler<E extends OutboxEvent = OutboxEvent> = (event: DeliveredEvent<E>) => Promise<void>;

// A claimed delivery, as `claim` returns it.
export interface ClaimedDelivery {
  readonly id: string;
  // The schema of the outbox it was claimed from, `tohe_<module>`.
  readonly schema: string;
  readonly eventId: string;
  readonly type: string;
  readonly payload: unknown;
  readonly subscriber: string;
  readonly attempts: number;
}

interface ClaimedRow {
  id: string;
  event_id: string;
  type: string;
  payload: unknown;
  subscriber: string;
  attempts: number;
}

const SUBSCRIBER_NAME = /^[a-z][a-z0-9_.-]*$/;

export class Outbox {
  readonly #db: Database;
  readonly #logger: Logger;
  readonly #clock: Clock;
  // module → its schema, `tohe_<module>`
  readonly #sources = new Map<string, string>();
  // type → subscriber name → handler
  readonly #subscribers = new Map<string, Map<string, EventHandler>>();
  #timer: NodeJS.Timeout | undefined;
  #tick: Promise<void> | undefined;
  #running = false;

  readonly #handlerTimeoutMs: number;
  readonly #stopTimeoutMs: number;

  constructor(db: Database, logger: Logger, clock: Clock = systemClock, options: OutboxOptions = {}) {
    this.#handlerTimeoutMs = options.handlerTimeoutMs ?? OUTBOX_HANDLER_TIMEOUT_MS;
    this.#stopTimeoutMs = options.stopTimeoutMs ?? OUTBOX_STOP_TIMEOUT_MS;
    this.#db = db;
    this.#logger = logger;
    this.#clock = clock;
  }

  // Declares that `module` has an outbox table, in its schema `tohe_<module>`. Its events are named
  // '<module>.<name>'.
  addSource(module: string): void {
    let schema: string;
    try {
      schema = schemaName(module);
    } catch {
      throw new Error(`outbox: "${module}" is not a module name`);
    }
    this.#sources.set(module, schema);
  }

  // Registers `handler` as `subscriber` for one event type. Register every subscriber while building the app, before
  // anything is emitted: an event reaches the subscribers registered when it is written.
  subscribe<E extends OutboxEvent>(type: E['type'], subscriber: string, handler: EventHandler<E>): void {
    this.#sourceOf(type);
    if (!SUBSCRIBER_NAME.test(subscriber)) throw new Error(`outbox: "${subscriber}" is not a subscriber name`);
    let handlers = this.#subscribers.get(type);
    if (handlers === undefined) {
      handlers = new Map();
      this.#subscribers.set(type, handlers);
    }
    if (handlers.has(subscriber)) throw new Error(`outbox: ${subscriber} already subscribes to ${type}`);
    handlers.set(subscriber, handler as EventHandler);
  }

  // Writes `event` into its module's outbox, one row per subscriber, inside the caller's transaction `tx`. Returns
  // the event id.
  async emit<E extends OutboxEvent>(tx: OutboxTransaction, event: E): Promise<string> {
    const schema = this.#sourceOf(event.type);
    const eventId = randomUUID();
    const subscribers = [...(this.#subscribers.get(event.type)?.keys() ?? [])];
    if (subscribers.length === 0) return eventId;
    const now = this.#clock();
    await sql`
      insert into ${sql.id(schema, 'outbox')} (event_id, type, payload, subscriber, created_at, next_attempt_at)
      select ${eventId}::uuid, ${event.type}, ${JSON.stringify(event.payload)}::jsonb, s, ${now}, ${now}
      from unnest(${subscribers}::text[]) as s`.execute(tx);
    return eventId;
  }

  // Starts polling every OUTBOX_POLL_INTERVAL_MS.
  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#schedule(0);
    this.#logger.info(
      { sources: [...this.#sources.values()], pollMs: OUTBOX_POLL_INTERVAL_MS, batch: OUTBOX_BATCH_SIZE },
      'outbox: dispatcher started',
    );
  }

  // Stops polling and waits for the pass in progress, at most the stop timeout. A claimed row not yet marked is
  // delivered again after its back-off by the next process.
  async stop(): Promise<void> {
    this.#running = false;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const tick = this.#tick;
    if (tick !== undefined) {
      const settled = await raceTimeout(
        tick.then(() => true),
        this.#stopTimeoutMs,
      );
      if (settled === undefined) {
        this.#logger.warn({ waitedMs: this.#stopTimeoutMs }, 'outbox: stopped with a pass still running');
        return;
      }
    }
    this.#logger.info('outbox: dispatcher stopped');
  }

  // One pass over every source: claims due rows and delivers them. Returns how many deliveries ran.
  async dispatchOnce(): Promise<number> {
    let delivered = 0;
    for (const module of this.#sources.keys()) {
      for (const row of await this.claim(module)) {
        await this.deliver(row);
        delivered += 1;
      }
    }
    return delivered;
  }

  // Claims up to OUTBOX_BATCH_SIZE due rows of the outbox of `module`, a declared source: counts the attempt and moves
  // `next_attempt_at` to the back-off time, so the row comes back by itself if this process dies before `deliver`
  // marks it.
  async claim(module: string): Promise<ClaimedDelivery[]> {
    const schema = this.#sources.get(module);
    if (schema === undefined) throw new Error(`outbox: no outbox source "${module}"`);
    const now = this.#clock();
    const table = sql.id(schema, 'outbox');
    // The back-off is computed in SQL from the new attempt count: 30 s · 2^(attempts), capped (see outboxBackoffMs).
    const { rows } = await sql<ClaimedRow>`
      update ${table} as o
      set attempts = o.attempts + 1,
          next_attempt_at = ${now}::timestamptz
            + least(${BACKOFF_BASE_MS}::bigint * power(2, least(o.attempts, 20))::bigint, ${BACKOFF_MAX_MS}::bigint)
              * interval '1 millisecond'
      where o.id in (
        select id from ${table}
        where processed_at is null and failed_at is null and next_attempt_at <= ${now}
        order by next_attempt_at, id
        limit ${OUTBOX_BATCH_SIZE}
        for update skip locked
      )
      returning o.id::text as id, o.event_id::text as event_id, o.type, o.payload, o.subscriber, o.attempts`.execute(
      this.#db,
    );
    return rows
      .map((row) => ({
        id: row.id,
        schema,
        eventId: row.event_id,
        type: row.type,
        payload: row.payload,
        subscriber: row.subscriber,
        attempts: row.attempts,
      }))
      .sort((a, b) => Number(BigInt(a.id) - BigInt(b.id)));
  }

  // Runs the subscriber of a claimed row and records the outcome.
  async deliver(row: ClaimedDelivery): Promise<void> {
    const table = sql.id(row.schema, 'outbox');
    const fields = { eventId: row.eventId, type: row.type, subscriber: row.subscriber, attempt: row.attempts };
    if (row.attempts > OUTBOX_MAX_ATTEMPTS) {
      // Claimed again after a crash on its last attempt: give up without running it once more.
      await this.#fail(row, 'attempt limit reached');
      return;
    }
    const handler = this.#subscribers.get(row.type)?.get(row.subscriber);
    try {
      if (handler === undefined) throw new Error('no such subscriber in this process');
      const run = handler({ eventId: row.eventId, type: row.type, payload: row.payload, attempt: row.attempts });
      const done = await raceTimeout(
        run.then(() => true),
        this.#handlerTimeoutMs,
      );
      if (done === undefined) {
        // Late failures of the abandoned call are only logged.
        run.catch((error: unknown) => this.#logger.warn({ ...fields, err: error }, 'outbox: timed-out handler failed'));
        throw new Error(`handler timed out after ${this.#handlerTimeoutMs} ms`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (row.attempts >= OUTBOX_MAX_ATTEMPTS) {
        await this.#fail(row, message);
        return;
      }
      await sql`update ${table} set last_error = ${truncate(message)} where id = ${row.id}::bigint`.execute(this.#db);
      this.#logger.warn({ ...fields, err: error }, 'outbox: delivery failed, will retry');
      return;
    }
    await sql`update ${table} set processed_at = ${this.#clock()} where id = ${row.id}::bigint`.execute(this.#db);
  }

  // Deletes the rows processed more than OUTBOX_RETENTION_DAYS ago, in every source. Returns how many went.
  async cleanup(): Promise<number> {
    const cutoff = new Date(this.#clock().getTime() - OUTBOX_RETENTION_DAYS * 86_400_000);
    let deleted = 0;
    for (const schema of this.#sources.values()) {
      const result = await sql`
        delete from ${sql.id(schema, 'outbox')} where processed_at < ${cutoff}`.execute(this.#db);
      deleted += Number(result.numAffectedRows ?? 0n);
    }
    return deleted;
  }

  async #fail(row: ClaimedDelivery, message: string): Promise<void> {
    await sql`
      update ${sql.id(row.schema, 'outbox')}
      set failed_at = ${this.#clock()}, last_error = ${truncate(message)}
      where id = ${row.id}::bigint`.execute(this.#db);
    this.#logger.error(
      { eventId: row.eventId, type: row.type, subscriber: row.subscriber, attempts: row.attempts, reason: message },
      'outbox: delivery given up after the attempt limit',
    );
  }

  // The schema of the outbox an event type is written to.
  #sourceOf(type: string): string {
    const [module, name, ...rest] = type.split('.');
    if (module === undefined || name === undefined || name === '' || rest.length > 0) {
      throw new Error(`outbox: "${type}" is not '<module>.<event>'`);
    }
    const schema = this.#sources.get(module);
    if (schema === undefined) throw new Error(`outbox: no outbox source "${module}" for ${type}`);
    return schema;
  }

  #schedule(delayMs: number): void {
    if (!this.#running) return;
    this.#timer = setTimeout(() => {
      this.#tick = this.#runTick();
    }, delayMs);
  }

  async #runTick(): Promise<void> {
    try {
      await this.dispatchOnce();
    } catch (error) {
      this.#logger.error({ err: error }, 'outbox: dispatch pass failed');
    } finally {
      this.#tick = undefined;
      this.#schedule(OUTBOX_POLL_INTERVAL_MS);
    }
  }
}

function truncate(message: string): string {
  return message.length > LAST_ERROR_MAX_LENGTH ? message.slice(0, LAST_ERROR_MAX_LENGTH) : message;
}

// `promise`'s value, or undefined once `ms` has passed first. The timer never keeps the process alive.
async function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
    timer.unref();
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
