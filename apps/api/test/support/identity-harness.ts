// A throwaway PostgreSQL with every module migrated, the app built on it with a fake clock, a recording subscriber of
// identity.profile_deleted (the "fake outbox reader" of identity spec §10), and a small client that keeps the device
// cookie like a browser does.
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { type App, buildApp } from '../../src/app.ts';
import { identityMigrations, PROFILE_DELETED, type ProfileDeletedEvent } from '../../src/modules/identity/index.ts';
import { savesMigrations } from '../../src/modules/saves/index.ts';
import { API_DB_POOL, createDb, type Database } from '../../src/platform/db.ts';
import { runMigrations } from '../../src/platform/migrations.ts';
import { Outbox } from '../../src/platform/outbox.ts';
import { startPostgres } from './postgres.ts';
import { PLAYERS_ORIGIN, testSettings } from './settings.ts';
import { silentLogger } from './silent-logger.ts';

export const DEVICE_COOKIE_NAME = '__Host-tohe_dev';
export const T0 = new Date('2026-12-07T00:00:00.000Z');
export const DAY_MS = 86_400_000;

export interface Harness {
  readonly container: StartedPostgreSqlContainer;
  readonly db: Database;
  readonly app: App;
  readonly outbox: Outbox;
  // Every identity.profile_deleted delivered so far, by profile id.
  readonly deleted: string[];
  // The fake clock: `advance(days)` moves it.
  now(): Date;
  advance(days: number): void;
  stop(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const container = await startPostgres();
  const db = createDb(container.getConnectionUri(), silentLogger, API_DB_POOL);
  await runMigrations(db, [identityMigrations, savesMigrations], silentLogger);
  let now = T0;
  const clock = () => new Date(now.getTime());
  const outbox = new Outbox(db, silentLogger, clock);
  const app = buildApp({ db, logger: silentLogger, settings: testSettings, clock, outbox });
  const deleted: string[] = [];
  outbox.subscribe<ProfileDeletedEvent>(PROFILE_DELETED, 'test.recorder', async (event) => {
    deleted.push(event.payload.profileId);
  });
  return {
    container,
    db,
    app,
    outbox,
    deleted,
    now: clock,
    advance(days) {
      now = new Date(now.getTime() + days * DAY_MS);
    },
    async stop() {
      await db.destroy();
      await container.stop();
    },
  };
}

let ipCounter = 0;
// A fresh documentation-range IPv4 address per call, so tests do not share a device-creation bucket.
export function freshIp(): string {
  ipCounter += 1;
  return `198.18.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

export interface CallOptions {
  readonly cookie?: string | undefined;
  readonly origin?: string | null;
  readonly contentType?: string | null;
  readonly secFetchSite?: string;
  readonly forwardedFor?: string;
  readonly socketAddress?: string;
}

export interface CallResult {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Headers;
  // The device credential the response set, if it set one.
  readonly setDevice: string | undefined;
  // The full Set-Cookie line of the device cookie, if any.
  readonly setCookieLine: string | undefined;
}

export async function call(
  app: App,
  method: 'GET' | 'POST' | 'OPTIONS',
  path: string,
  body?: unknown,
  options: CallOptions = {},
): Promise<CallResult> {
  const headers = new Headers();
  if (method === 'POST') {
    const origin = options.origin === undefined ? PLAYERS_ORIGIN : options.origin;
    if (origin !== null) headers.set('origin', origin);
    const contentType = options.contentType === undefined ? 'application/json' : options.contentType;
    if (contentType !== null) headers.set('content-type', contentType);
  }
  if (options.secFetchSite !== undefined) headers.set('sec-fetch-site', options.secFetchSite);
  if (options.cookie !== undefined) headers.set('cookie', `${DEVICE_COOKIE_NAME}=${options.cookie}`);
  headers.set('x-forwarded-for', options.forwardedFor ?? freshIp());
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    // As a browser sends a string body: with its Content-Length (the save routes require it).
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    headers.set('content-length', String(Buffer.byteLength(text, 'utf8')));
    init.body = text;
  }
  const env = { incoming: { socket: { remoteAddress: options.socketAddress ?? '127.0.0.1' } } };
  const response = await app.http.request(path, init, env);
  const text = await response.text();
  const setCookieLine = response.headers.getSetCookie().find((line) => line.startsWith(`${DEVICE_COOKIE_NAME}=`));
  const setDevice = setCookieLine?.slice(DEVICE_COOKIE_NAME.length + 1).split(';', 1)[0];
  return {
    status: response.status,
    body: text === '' ? undefined : JSON.parse(text),
    headers: response.headers,
    setDevice,
    setCookieLine,
  };
}

export const PROFILES_PATH = '/api/identity/device-profiles';

export function createProfile(app: App, profileId: string, options: CallOptions = {}, extra: object = {}) {
  return call(app, 'POST', PROFILES_PATH, { profileId, ...extra }, options);
}

export function listProfiles(app: App, cookie?: string) {
  return call(app, 'GET', PROFILES_PATH, undefined, { cookie });
}

export function deleteProfile(app: App, profileId: string, cookie?: string) {
  return call(app, 'POST', `${PROFILES_PATH}/${profileId}/delete`, {}, { cookie });
}

// A new device with one profile; returns its credential.
export async function newDevice(app: App, profileId: string): Promise<string> {
  const created = await createProfile(app, profileId);
  if (created.status !== 201 || created.setDevice === undefined) {
    throw new Error(`could not create a device: ${created.status} ${JSON.stringify(created.body)}`);
  }
  return created.setDevice;
}

export async function count(db: Database, table: string): Promise<number> {
  const { rows } = await sql<{ n: string }>`select count(*) as n from ${sql.table(`identity.${table}`)}`.execute(db);
  return Number(rows[0]?.n ?? 0);
}

export async function profileOwner(db: Database, profileId: string): Promise<string | null | undefined> {
  const { rows } = await sql<{ device_id: string | null }>`
    select device_id from identity.profiles where id = ${profileId}`.execute(db);
  return rows[0]?.device_id;
}
