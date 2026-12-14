// The outbox dispatcher of platform/outbox.ts (packet K8, I2), on a fixture module whose schema, tohe_fixture, copies
// the documented table.
import { Writable } from 'node:stream';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { API_DB_POOL, createDb, type Database } from '../src/platform/db.ts';
import {
  OUTBOX_HANDLER_TIMEOUT_MS,
  OUTBOX_MAX_ATTEMPTS,
  Outbox,
  type OutboxOptions,
  outboxBackoffMs,
} from '../src/platform/outbox.ts';
import { startPostgres } from './support/postgres.ts';
import { silentLogger } from './support/silent-logger.ts';

interface Ping {
  readonly type: 'fixture.ping';
  readonly payload: { readonly n: number };
}

let container: StartedPostgreSqlContainer;
let db: Database;
let now: Date;
const clock = () => new Date(now.getTime());
const advance = (ms: number) => {
  now = new Date(now.getTime() + ms);
};

beforeAll(async () => {
  container = await startPostgres();
  db = createDb(container.getConnectionUri(), silentLogger, API_DB_POOL);
  await sql`create schema tohe_fixture`.execute(db);
  await sql`
    create table tohe_fixture.outbox (
      id bigint generated always as identity primary key,
      event_id uuid not null,
      type text not null,
      payload jsonb not null,
      subscriber text not null,
      created_at timestamptz not null,
      attempts integer not null default 0,
      next_attempt_at timestamptz not null,
      processed_at timestamptz,
      failed_at timestamptz,
      last_error text,
      unique (event_id, subscriber)
    )`.execute(db);
});

afterAll(async () => {
  await db?.destroy();
  await container?.stop();
});

beforeEach(async () => {
  now = new Date('2026-12-07T00:00:00.000Z');
  await sql`truncate tohe_fixture.outbox`.execute(db);
});

function outboxWith(logger = silentLogger, options: OutboxOptions = {}) {
  const outbox = new Outbox(db, logger, clock, options);
  outbox.addSource('fixture');
  return outbox;
}

async function emitPing(outbox: Outbox, n: number): Promise<string> {
  return db.transaction().execute((tx) => outbox.emit<Ping>(tx, { type: 'fixture.ping', payload: { n } }));
}

function captureLogs() {
  const lines: Record<string, unknown>[] = [];
  const sink = new Writable({
    write(chunk, _encoding, done) {
      lines.push(JSON.parse(String(chunk)));
      done();
    },
  });
  return { lines, logger: pino({ level: 'warn' }, sink) };
}

function recorder() {
  const calls: { eventId: string; n: number; attempt: number }[] = [];
  return {
    calls,
    handler: async (event: { eventId: string; payload: { n: number }; attempt: number }) => {
      calls.push({ eventId: event.eventId, n: event.payload.n, attempt: event.attempt });
    },
  };
}

describe('outbox dispatcher', () => {
  it('delivers an event once to each subscriber', async () => {
    const outbox = outboxWith();
    const a = recorder();
    const b = recorder();
    outbox.subscribe<Ping>('fixture.ping', 'module_a.ping', a.handler);
    outbox.subscribe<Ping>('fixture.ping', 'module_b.ping', b.handler);
    const eventId = await emitPing(outbox, 1);

    expect(await outbox.dispatchOnce()).toBe(2);
    expect(a.calls).toEqual([{ eventId, n: 1, attempt: 1 }]);
    expect(b.calls).toEqual([{ eventId, n: 1, attempt: 1 }]);
    advance(24 * 3_600_000);
    expect(await outbox.dispatchOnce()).toBe(0);
    expect(a.calls).toHaveLength(1);
    expect(b.calls).toHaveLength(1);
  });

  it('writes nothing when the transaction of the change rolls back', async () => {
    const outbox = outboxWith();
    const a = recorder();
    outbox.subscribe<Ping>('fixture.ping', 'module_a.ping', a.handler);
    await expect(
      db.transaction().execute(async (tx) => {
        await outbox.emit<Ping>(tx, { type: 'fixture.ping', payload: { n: 2 } });
        throw new Error('the change failed');
      }),
    ).rejects.toThrow('the change failed');
    expect(await outbox.dispatchOnce()).toBe(0);
    expect(a.calls).toEqual([]);
  });

  it('delivers again after a crash before it marks the delivery', async () => {
    const crashed = outboxWith();
    const restarted = outboxWith();
    const calls: number[] = [];
    for (const outbox of [crashed, restarted]) {
      outbox.subscribe<Ping>('fixture.ping', 'module_a.ping', async (event) => {
        calls.push(event.attempt);
      });
    }
    await emitPing(crashed, 3);

    // The first process claims the row, runs the handler, and dies before marking it.
    const [claimed] = await crashed.claim('fixture');
    expect(claimed).toBeDefined();
    calls.push(claimed?.attempts ?? 0);

    // The lease holds until the back-off has passed, then the next process delivers it again.
    expect(await restarted.dispatchOnce()).toBe(0);
    advance(outboxBackoffMs(1));
    expect(await restarted.dispatchOnce()).toBe(1);
    expect(calls).toEqual([1, 2]);
    advance(24 * 3_600_000);
    expect(await restarted.dispatchOnce()).toBe(0);
  });

  it('retries only the failing subscriber', async () => {
    const outbox = outboxWith();
    const a = recorder();
    let bCalls = 0;
    outbox.subscribe<Ping>('fixture.ping', 'module_a.ping', a.handler);
    outbox.subscribe<Ping>('fixture.ping', 'module_b.ping', async () => {
      bCalls += 1;
      if (bCalls === 1) throw new Error('b is down');
    });
    await emitPing(outbox, 4);

    await outbox.dispatchOnce();
    expect(a.calls).toHaveLength(1);
    expect(bCalls).toBe(1);
    const { rows } = await sql<{ last_error: string | null }>`
      select last_error from tohe_fixture.outbox where subscriber = 'module_b.ping'`.execute(db);
    expect(rows[0]?.last_error).toBe('b is down');

    advance(outboxBackoffMs(1));
    expect(await outbox.dispatchOnce()).toBe(1);
    expect(a.calls).toHaveLength(1);
    expect(bCalls).toBe(2);
  });

  it('backs off exponentially and stops after the attempt limit with an error log naming the event and subscriber', async () => {
    const lines: Record<string, unknown>[] = [];
    const sink = new Writable({
      write(chunk, _encoding, done) {
        lines.push(JSON.parse(String(chunk)));
        done();
      },
    });
    const outbox = outboxWith(pino({ level: 'warn' }, sink));
    let calls = 0;
    outbox.subscribe<Ping>('fixture.ping', 'module_b.ping', async () => {
      calls += 1;
      throw new Error('always down');
    });
    const eventId = await emitPing(outbox, 5);

    const waits: number[] = [];
    for (let round = 0; round < OUTBOX_MAX_ATTEMPTS + 3; round += 1) {
      await outbox.dispatchOnce();
      const { rows } = await sql<{ next_attempt_at: Date }>`
        select next_attempt_at from tohe_fixture.outbox where event_id = ${eventId}`.execute(db);
      const next = rows[0]?.next_attempt_at;
      if (next !== undefined && next > now) waits.push(next.getTime() - now.getTime());
      advance(2 * 3_600_000);
    }
    expect(calls).toBe(OUTBOX_MAX_ATTEMPTS);
    expect(waits.slice(0, 4)).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(Math.max(...waits)).toBe(3_600_000);
    const { rows } = await sql<{ failed_at: Date | null; attempts: number }>`
      select failed_at, attempts from tohe_fixture.outbox where event_id = ${eventId}`.execute(db);
    expect(rows[0]).toMatchObject({ failed_at: expect.any(Date), attempts: OUTBOX_MAX_ATTEMPTS });
    const given = lines.filter((line) => line.level === 50);
    expect(given).toHaveLength(1);
    expect(given[0]).toMatchObject({ eventId, subscriber: 'module_b.ping', attempts: OUTBOX_MAX_ATTEMPTS });
  });

  it('cleanup deletes processed rows after 7 days and keeps the rest', async () => {
    const outbox = outboxWith();
    outbox.subscribe<Ping>('fixture.ping', 'module_a.ping', async () => undefined);
    await emitPing(outbox, 6);
    await outbox.dispatchOnce();
    await emitPing(outbox, 7); // left pending
    advance(7 * 86_400_000 - 1);
    expect(await outbox.cleanup()).toBe(0);
    advance(2);
    expect(await outbox.cleanup()).toBe(1);
    const { rows } = await sql<{ n: string }>`select count(*) as n from tohe_fixture.outbox`.execute(db);
    expect(Number(rows[0]?.n)).toBe(1);
  });

  it('runs on its own once started, and stops cleanly', async () => {
    now = new Date();
    const outbox = new Outbox(db, silentLogger);
    outbox.addSource('fixture');
    const a = recorder();
    outbox.subscribe<Ping>('fixture.ping', 'module_a.ping', a.handler);
    outbox.start();
    await emitPing(outbox, 8);
    for (let i = 0; i < 50 && a.calls.length === 0; i += 1) await new Promise((r) => setTimeout(r, 100));
    await outbox.stop();
    expect(a.calls.map((c) => c.n)).toEqual([8]);
  });

  it('refuses events and subscriptions outside a declared source', () => {
    const outbox = outboxWith();
    expect(() => outbox.subscribe('other.ping', 'x.y', async () => undefined)).toThrow(/no outbox source/);
    expect(() => outbox.subscribe('fixture', 'x.y', async () => undefined)).toThrow(/<module>.<event>/);
    outbox.subscribe('fixture.ping', 'x.y', async () => undefined);
    expect(() => outbox.subscribe('fixture.ping', 'x.y', async () => undefined)).toThrow(/already/);
  });

  it('counts a handler that does not settle within the timeout as a failed attempt, logged with the event and subscriber', async () => {
    expect(OUTBOX_HANDLER_TIMEOUT_MS).toBeLessThan(outboxBackoffMs(1));
    const { lines, logger } = captureLogs();
    const outbox = outboxWith(logger, { handlerTimeoutMs: 50 });
    let release: () => void = () => undefined;
    outbox.subscribe<Ping>(
      'fixture.ping',
      'module_slow.ping',
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const eventId = await emitPing(outbox, 9);

    const started = Date.now();
    expect(await outbox.dispatchOnce()).toBe(1);
    expect(Date.now() - started).toBeLessThan(2_000);
    const { rows } = await sql<{ attempts: number; processed_at: Date | null; last_error: string | null }>`
      select attempts, processed_at, last_error from tohe_fixture.outbox where event_id = ${eventId}`.execute(db);
    expect(rows[0]).toEqual({ attempts: 1, processed_at: null, last_error: 'handler timed out after 50 ms' });
    expect(lines.find((line) => line.msg === 'outbox: delivery failed, will retry')).toMatchObject({
      eventId,
      subscriber: 'module_slow.ping',
    });
    release();
  });

  it('stop() returns within its bound while a pass is still running', async () => {
    now = new Date();
    const { lines, logger } = captureLogs();
    const outbox = new Outbox(db, logger, undefined, { stopTimeoutMs: 100 });
    outbox.addSource('fixture');
    let entered = false;
    let release: () => void = () => undefined;
    outbox.subscribe<Ping>('fixture.ping', 'module_slow.ping', () => {
      entered = true;
      return new Promise<void>((resolve) => (release = resolve));
    });
    outbox.start();
    await emitPing(outbox, 10);
    for (let i = 0; i < 50 && !entered; i += 1) await new Promise((r) => setTimeout(r, 100));
    expect(entered).toBe(true);

    const started = Date.now();
    await outbox.stop();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(lines.some((line) => line.msg === 'outbox: stopped with a pass still running')).toBe(true);
    release();
    await new Promise((r) => setTimeout(r, 200));
  });
});
