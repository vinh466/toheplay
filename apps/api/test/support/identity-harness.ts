// A throwaway PostgreSQL with every module migrated, the app built on it with a fake clock, a recording subscriber of
// identity.profile_deleted (the "fake outbox reader" of identity spec §10), the owner's commands on the same clock, and
// a small client that keeps the device cookie like a browser does.
import { randomBytes, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { type App, buildApp } from '../../src/app.ts';
import {
  createOwnerCommands,
  identityMigrations,
  type OwnerCommands,
  PROFILE_DELETED,
  type ProfileDeletedEvent,
} from '../../src/modules/identity/index.ts';
import { savesMigrations } from '../../src/modules/saves/index.ts';
import { API_DB_POOL, createDb, type Database } from '../../src/platform/db.ts';
import type { Logger } from '../../src/platform/logger.ts';
import { runMigrations } from '../../src/platform/migrations.ts';
import { Outbox } from '../../src/platform/outbox.ts';
import { startPostgres } from './postgres.ts';
import { PLAYERS_ORIGIN, TEST_CODE_KEY, testSettings } from './settings.ts';
import { silentLogger } from './silent-logger.ts';

export const DEVICE_COOKIE_NAME = '__Host-tohe_dev';
export const T0 = new Date('2026-12-07T00:00:00.000Z');
export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

export const REDEEM_PATH = '/api/identity/invites/redeem';
export const CHECK_PATH = '/api/identity/usernames/check';
export const ME_PATH = '/api/identity/me';
export const DELETE_ME_PATH = '/api/identity/me/delete';
export const LINK_CODES_PATH = '/api/identity/link-codes';
export const LINK_REDEEM_PATH = '/api/identity/link-codes/redeem';

export interface Harness {
  readonly container: StartedPostgreSqlContainer;
  readonly db: Database;
  readonly app: App;
  readonly outbox: Outbox;
  // The owner's commands (identity §4.6), on the harness's clock and database.
  readonly owner: OwnerCommands;
  // Every identity.profile_deleted delivered so far, by profile id.
  readonly deleted: string[];
  // The fake clock: `advance(days)` and `advanceMs(ms)` move it.
  now(): Date;
  advance(days: number): void;
  advanceMs(ms: number): void;
  stop(): Promise<void>;
}

export interface HarnessOptions {
  // The logger of the app and the owner's commands; silent by default.
  readonly logger?: Logger;
}

export async function startHarness(options: HarnessOptions = {}): Promise<Harness> {
  const logger = options.logger ?? silentLogger;
  const container = await startPostgres();
  const db = createDb(container.getConnectionUri(), silentLogger, API_DB_POOL);
  await runMigrations(db, [identityMigrations, savesMigrations], silentLogger);
  let now = T0;
  const clock = () => new Date(now.getTime());
  const outbox = new Outbox(db, silentLogger, clock);
  const app = buildApp({ db, logger, settings: testSettings, clock, outbox });
  const owner = createOwnerCommands({ db, logger, codeKey: TEST_CODE_KEY, clock });
  const deleted: string[] = [];
  outbox.subscribe<ProfileDeletedEvent>(PROFILE_DELETED, 'test.recorder', async (event) => {
    deleted.push(event.payload.profileId);
  });
  return {
    container,
    db,
    app,
    outbox,
    owner,
    deleted,
    now: clock,
    advance(days) {
      now = new Date(now.getTime() + days * DAY_MS);
    },
    advanceMs(ms) {
      now = new Date(now.getTime() + ms);
    },
    async stop() {
      await db.destroy();
      await container.stop();
    },
  };
}

export interface CallOptions {
  // The device credential, sent as __Host-tohe_dev.
  readonly cookie?: string | undefined;
  // A whole Cookie header instead (T-19).
  readonly cookieHeader?: string;
  readonly origin?: string | null;
  readonly contentType?: string | null;
  readonly secFetchSite?: string;
  readonly forwardedFor?: string;
}

export interface CallResult {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Headers;
  // The device credential the response set last, if it set one ('' when it cleared the cookie).
  readonly setDevice: string | undefined;
  // The full Set-Cookie line of that device cookie, if any.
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
  if (options.cookieHeader !== undefined) headers.set('cookie', options.cookieHeader);
  if (options.forwardedFor !== undefined) headers.set('x-forwarded-for', options.forwardedFor);
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    // As a browser sends a string body: with its Content-Length (the save routes require it).
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    headers.set('content-length', String(Buffer.byteLength(text, 'utf8')));
    init.body = text;
  }
  const response = await app.http.request(path, init);
  const text = await response.text();
  const setCookieLine = response.headers
    .getSetCookie()
    .filter((line) => line.startsWith(`${DEVICE_COOKIE_NAME}=`))
    .at(-1);
  const setDevice = setCookieLine?.slice(DEVICE_COOKIE_NAME.length + 1).split(';', 1)[0];
  return {
    status: response.status,
    body: text === '' ? undefined : JSON.parse(text),
    headers: response.headers,
    setDevice,
    setCookieLine,
  };
}

export function newNonce(): string {
  return randomBytes(32).toString('base64url');
}

// A fresh username of the pattern of §2.2.
export function newUsername(): string {
  return `p${randomBytes(6).toString('hex')}`;
}

export interface RedeemBody {
  readonly code: string;
  readonly username?: string;
  readonly profileId?: string;
  readonly nonce?: string;
  readonly avatar?: string;
}

// POST /invites/redeem with a fresh username, profile id and nonce unless given.
export function redeem(app: App, body: RedeemBody, options: CallOptions = {}) {
  return call(
    app,
    'POST',
    REDEEM_PATH,
    { username: newUsername(), profileId: randomUUID(), nonce: newNonce(), ...body },
    options,
  );
}

export function checkUsername(app: App, code: string, username: string, options: CallOptions = {}) {
  return call(app, 'POST', CHECK_PATH, { code, username }, options);
}

export function getMe(app: App, cookie: string | undefined, options: CallOptions = {}) {
  return call(app, 'GET', ME_PATH, undefined, { cookie, ...options });
}

export function deleteMe(app: App, username: string, cookie: string | undefined) {
  return call(app, 'POST', DELETE_ME_PATH, { username }, { cookie });
}

export function createLinkCode(app: App, cookie: string | undefined) {
  return call(app, 'POST', LINK_CODES_PATH, {}, { cookie });
}

export function redeemLinkCode(app: App, code: string, cookie?: string, options: CallOptions = {}) {
  return call(app, 'POST', LINK_REDEEM_PATH, { code }, { cookie, ...options });
}

export interface Player {
  readonly profileId: string;
  readonly username: string;
  readonly cookie: string;
}

// A new profile on a new device, through an invite the owner made.
export async function newPlayer(h: Harness, options: CallOptions = {}): Promise<Player> {
  const invite = await h.owner.createInvite();
  const profileId = randomUUID();
  const username = newUsername();
  const redeemed = await redeem(h.app, { code: invite.code, profileId, username }, options);
  if (redeemed.status !== 201 || redeemed.setDevice === undefined) {
    throw new Error(`could not redeem an invite: ${redeemed.status} ${JSON.stringify(redeemed.body)}`);
  }
  return { profileId, username, cookie: redeemed.setDevice };
}

export async function count(db: Database, table: string): Promise<number> {
  const { rows } = await sql<{ n: string }>`select count(*) as n from ${sql.table(`tohe_identity.${table}`)}`.execute(
    db,
  );
  return Number(rows[0]?.n ?? 0);
}

export async function profileExists(db: Database, profileId: string): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`select id from tohe_identity.profiles where id = ${profileId}`.execute(db);
  return rows.length === 1;
}

// The ids of the devices holding a profile.
export async function devicesOf(db: Database, profileId: string): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    select id from tohe_identity.devices where profile_id = ${profileId} order by id`.execute(db);
  return rows.map((row) => row.id);
}

// The points a limiter key holds; 0 when it has no row.
export async function pointsOf(db: Database, key: string): Promise<number> {
  const { rows } = await sql<{ points: number }>`
    select points from tohe_identity.rate_limits where key = ${key}`.execute(db);
  return rows[0]?.points ?? 0;
}
