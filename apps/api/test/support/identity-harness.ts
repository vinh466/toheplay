// A throwaway PostgreSQL with every module migrated, the app built on it with a fake clock and a fake sign-in provider
// (fake-provider.ts), a recording subscriber of identity.profile_deleted (the "fake outbox reader" of identity spec
// §10), the owner's commands on the same clock, and a small client that keeps the device cookie like a browser does.
import { randomBytes } from 'node:crypto';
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
import type { OidcSettings } from '../../src/platform/config.ts';
import { API_DB_POOL, createDb, type Database } from '../../src/platform/db.ts';
import type { Logger } from '../../src/platform/logger.ts';
import { runMigrations } from '../../src/platform/migrations.ts';
import { Outbox } from '../../src/platform/outbox.ts';
import { type FakeProvider, fakeProvider } from './fake-provider.ts';
import { startPostgres } from './postgres.ts';
import { PLAYERS_ORIGIN, TEST_CODE_KEY, testSettings } from './settings.ts';
import { silentLogger } from './silent-logger.ts';

export const DEVICE_COOKIE_NAME = '__Host-tohe_dev';
export const SIGNIN_COOKIE_NAME = '__Host-tohe_signin';
export const T0 = new Date('2026-12-07T00:00:00.000Z');
export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

export const START_PATH = '/api/identity/sign-in/start';
export const FINISH_PATH = '/api/identity/sign-in/finish';
export const CHECK_PATH = '/api/identity/usernames/check';
export const ME_PATH = '/api/identity/me';
export const DELETE_ME_PATH = '/api/identity/me/delete';
export const INVITES_PATH = '/api/identity/invites';
export const SIGN_OUT_PATH = '/api/identity/me/sign-out';

export interface Harness {
  readonly container: StartedPostgreSqlContainer;
  readonly db: Database;
  readonly app: App;
  readonly outbox: Outbox;
  // The owner's commands (identity §4.6), on the harness's clock and database.
  readonly owner: OwnerCommands;
  // Every identity.profile_deleted delivered so far, by profile id.
  readonly deleted: string[];
  // The fake sign-in provider the app uses, unless HarnessOptions.provider named a real one.
  readonly provider: FakeProvider;
  // The fake clock: `advance(days)` and `advanceMs(ms)` move it.
  now(): Date;
  advance(days: number): void;
  advanceMs(ms: number): void;
  stop(): Promise<void>;
}

export interface HarnessOptions {
  // The logger of the app and the owner's commands; silent by default.
  readonly logger?: Logger;
  // A real provider at this issuer (the mock in a container, mock-provider.ts) instead of the fake one.
  readonly provider?: OidcSettings;
}

export async function startHarness(options: HarnessOptions = {}): Promise<Harness> {
  const logger = options.logger ?? silentLogger;
  const container = await startPostgres();
  const db = createDb(container.getConnectionUri(), silentLogger, API_DB_POOL);
  await runMigrations(db, [identityMigrations, savesMigrations], silentLogger);
  let now = T0;
  const clock = () => new Date(now.getTime());
  const outbox = new Outbox(db, silentLogger, clock);
  const provider = fakeProvider();
  const app = buildApp({
    db,
    logger,
    settings: options.provider === undefined ? testSettings : { ...testSettings, oidc: options.provider },
    clock,
    outbox,
    ...(options.provider === undefined ? { oidcProvider: provider } : {}),
  });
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
    provider,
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
  // The sign-in cookie's value, sent as __Host-tohe_signin beside the device cookie.
  readonly signin?: string | undefined;
  // A whole Cookie header instead of the device cookie (T-19); the sign-in cookie is still added.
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
  // The sign-in cookie's value the response set last, if it set one ('' when it cleared it).
  readonly setSignin: string | undefined;
  // The full Set-Cookie line of that sign-in cookie, if any.
  readonly signinCookieLine: string | undefined;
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
  const cookies = [
    ...(options.cookieHeader !== undefined
      ? [options.cookieHeader]
      : options.cookie === undefined
        ? []
        : [`${DEVICE_COOKIE_NAME}=${options.cookie}`]),
    ...(options.signin === undefined ? [] : [`${SIGNIN_COOKIE_NAME}=${options.signin}`]),
  ];
  if (cookies.length > 0) headers.set('cookie', cookies.join('; '));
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
  const signinCookieLine = response.headers
    .getSetCookie()
    .filter((line) => line.startsWith(`${SIGNIN_COOKIE_NAME}=`))
    .at(-1);
  const setSignin = signinCookieLine?.slice(SIGNIN_COOKIE_NAME.length + 1).split(';', 1)[0];
  return {
    status: response.status,
    body: text === '' ? undefined : JSON.parse(text),
    headers: response.headers,
    setDevice,
    setCookieLine,
    setSignin,
    signinCookieLine,
  };
}

// A fresh username of the pattern of §2.2.
export function newUsername(): string {
  return `p${randomBytes(6).toString('hex')}`;
}

// A fresh subject at the provider: one Google account.
export function newSubject(): string {
  return `sub-${randomBytes(8).toString('hex')}`;
}

export interface StartedSignIn {
  // The sign-in cookie's value.
  readonly signin: string;
  // The state the provider sends back.
  readonly state: string;
}

// POST /sign-in/start; throws unless it answered 200 with a URL and the cookie.
export async function startSignIn(app: App, options: CallOptions = {}): Promise<StartedSignIn> {
  const started = await call(app, 'POST', START_PATH, {}, options);
  const url = (started.body as { url?: string } | undefined)?.url;
  const state = url === undefined ? null : new URL(url).searchParams.get('state');
  if (started.status !== 200 || started.setSignin === undefined || state === null) {
    throw new Error(`could not start a sign-in: ${started.status} ${JSON.stringify(started.body)}`);
  }
  return { signin: started.setSignin, state };
}

export interface InviteBody {
  readonly code: string;
  readonly username?: string;
  readonly avatar?: string;
}

export interface SignInOptions extends CallOptions {
  // An invite; its username is a fresh one unless given.
  readonly invite?: InviteBody;
  // The query the hub sends back; by default `code=<subject>&state=<the started state>`.
  readonly query?: (started: StartedSignIn) => string;
}

// A whole sign-in as the hub runs it: start, the provider (fake), then finish with the redirect's query.
export async function signIn(app: App, subject: string, options: SignInOptions = {}): Promise<CallResult> {
  const { invite, query, ...callOptions } = options;
  const started = await startSignIn(app, callOptions);
  const body = {
    query: query?.(started) ?? `code=${encodeURIComponent(subject)}&state=${encodeURIComponent(started.state)}`,
    ...(invite === undefined ? {} : { invite: { username: newUsername(), ...invite } }),
  };
  return call(app, 'POST', FINISH_PATH, body, { ...callOptions, signin: started.signin });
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

// A new account signing in with an invite: the old "redeem".
export function signUp(app: App, invite: InviteBody, options: CallOptions = {}): Promise<CallResult> {
  return signIn(app, newSubject(), { ...options, invite });
}

export function signOut(app: App, cookie: string | undefined) {
  return call(app, 'POST', SIGN_OUT_PATH, {}, { cookie });
}

export interface Player {
  readonly profileId: string;
  readonly username: string;
  readonly cookie: string;
  // The account at the provider.
  readonly subject: string;
}

// A new profile on a new device: a new account signs in with an invite the owner made.
export async function newPlayer(h: Harness, options: CallOptions = {}): Promise<Player> {
  const invite = await h.owner.createInvite();
  const username = newUsername();
  const subject = newSubject();
  const signedIn = await signIn(h.app, subject, { ...options, invite: { code: invite.code, username } });
  const profileId = (signedIn.body as { profileId?: string } | undefined)?.profileId;
  if (signedIn.status !== 201 || signedIn.setDevice === undefined || profileId === undefined) {
    throw new Error(`could not sign in with an invite: ${signedIn.status} ${JSON.stringify(signedIn.body)}`);
  }
  return { profileId, username, cookie: signedIn.setDevice, subject };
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
