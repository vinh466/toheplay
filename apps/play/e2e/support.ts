// What the E2E specs share (packets K5b, B11, and identity-oidc, O10): the stack's database, invites made by the owner's
// commands' logic (`createOwnerCommands`, run against the stack's database: the command line prints a code only to a
// terminal, K8b B4), and joining through the hub's own entry flow and the mock sign-in provider's login form. Works
// against the harness's stack and against a deployed one (TOHE_E2E_BASE_URL).
import { randomBytes } from 'node:crypto';
import { type BrowserContext, test as base, expect, type Page } from '@playwright/test';
import { createOwnerCommands, type OwnerCommands } from '@toheplay/api/src/modules/identity/index.ts';
import { createDb, type Database } from '@toheplay/api/src/platform/db.ts';
import { createLogger } from '@toheplay/api/src/platform/logger.ts';
import pg from 'pg';
import { e2eBackend, e2eOrigins } from './harness.ts';

export interface Backend {
  /** The owner's commands on the stack's database. */
  readonly owner: OwnerCommands;
  /** One query on the stack's database. */
  query<T>(text: string, values?: unknown[]): Promise<T[]>;
}

/** The owner's commands and queries on the stack's database, on a pool of 1 each. */
export function openBackend(): { backend: Backend; close(): Promise<void> } {
  const { databaseUrl, codeKey } = e2eBackend();
  const db: Database = createDb(databaseUrl, createLogger('silent'), {
    max: 1,
    idleTimeoutMillis: 10_000,
    statementTimeoutMillis: 10_000,
  });
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const owner = createOwnerCommands({
    db,
    logger: createLogger('silent'),
    codeKey: Buffer.from(codeKey, 'base64url'),
  });
  return {
    backend: {
      owner,
      query: async <T>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows as T[],
    },
    close: async () => {
      await pool.end();
      await db.destroy();
    },
  };
}

/** One Content Security Policy violation, as a document reported it. */
interface Violation {
  readonly document: string;
  readonly directive: string;
  readonly blocked: string;
  readonly sample: string;
}

/** The violations of the running test, while it runs; a worker runs one test at a time. */
let violations: string[] | undefined;

const CSP_BINDING = '__toheCspViolation';

/**
 * Records every Content Security Policy violation of the context's documents, frames included, into the running
 * test's list, which fails the test unless it is empty (packet K9b, E5). The `context` fixture is watched already; a
 * test watches each other context it makes.
 */
export async function watchCsp(context: BrowserContext): Promise<void> {
  const list = violations;
  if (!list) throw new Error('e2e: watchCsp runs inside a test only');
  await context.exposeBinding(CSP_BINDING, (_source, violation: Violation) => {
    list.push(
      `${violation.document}: ${violation.directive} blocked ${violation.blocked || '(inline)'} ${violation.sample}`,
    );
  });
  await context.addInitScript((binding) => {
    document.addEventListener(
      'securitypolicyviolation',
      (event) => {
        const report = (window as unknown as Record<string, (violation: Violation) => void>)[binding];
        report?.({
          document: event.documentURI,
          directive: event.effectiveDirective,
          blocked: event.blockedURI,
          sample: event.sample,
        });
      },
      true,
    );
  }, CSP_BINDING);
}

/**
 * What failed to be drawn in any page or frame of the context. A shader that does not compile draws nothing and stops
 * nothing: a game goes on without its land, its buttons work, and only the console says so.
 */
function drawingFaults(context: BrowserContext): string[] {
  const list: string[] = [];
  context.on('console', (message) => {
    if (message.type() === 'error' && /shader|webgl|three\./i.test(message.text())) list.push(message.text());
  });
  return list;
}

/**
 * `test` with a worker-scoped `backend` (one pool of 1 per worker, closed when the worker ends) and test-scoped checks
 * that no document broke its Content Security Policy and that everything a game draws could be drawn.
 */
export const test = base.extend<{ cspViolations: string[] }, { backend: Backend }>({
  cspViolations: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures a fixture uses from its first argument.
    async ({}, use) => {
      const list: string[] = [];
      violations = list;
      try {
        await use(list);
      } finally {
        violations = undefined;
      }
      expect(list, 'Content Security Policy violations').toEqual([]);
    },
    { auto: true },
  ],
  context: async ({ context, cspViolations: _ }, use) => {
    await watchCsp(context);
    const faults = drawingFaults(context);
    await use(context);
    expect(faults, 'what could not be drawn').toEqual([]);
  },
  backend: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures a fixture uses from its first argument.
    async ({}, use) => {
      const { backend, close } = openBackend();
      try {
        await use(backend);
      } finally {
        await close();
      }
    },
    { scope: 'worker' },
  ],
});

export { expect };

export const url = (path: string) => `${e2eOrigins().play}/play/${path}`;

/** A username no other test takes: 3 to 20 of a-z, 0-9. */
export function newUsername(): string {
  return `p${randomBytes(6).toString('hex')}`;
}

/** A key of the hub's stores: `meta`'s name, or `[profileId, gameId]`. */
type Key = string | string[];

type Operation =
  | { readonly kind: 'get'; readonly store: string; readonly key: Key }
  | { readonly kind: 'delete'; readonly store: string; readonly key: Key }
  | { readonly kind: 'index'; readonly store: string; readonly index: string; readonly key: Key };

/**
 * One request on the hub's IndexedDB (`tohe-play`, packet K5a, H10), made directly rather than through the E2E
 * build's test hook, so the same test runs against a production build (K9b).
 */
async function idb<T>(page: Page, operation: Operation): Promise<T> {
  const result: unknown = await page.evaluate(
    (op: Operation) =>
      new Promise<unknown>((done, fail) => {
        const open = indexedDB.open('tohe-play');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(op.store)) {
            db.close();
            return done(undefined);
          }
          const store = db.transaction(op.store, op.kind === 'delete' ? 'readwrite' : 'readonly').objectStore(op.store);
          const request =
            op.kind === 'get'
              ? store.get(op.key)
              : op.kind === 'delete'
                ? store.delete(op.key)
                : store.index(op.index).getAll(op.key);
          request.onsuccess = () => {
            db.close();
            done(request.result);
          };
          request.onerror = () => fail(request.error);
        };
      }),
    operation,
  );
  return result as T;
}

export interface DeviceRecord {
  readonly data: unknown;
  readonly base: number | null;
  readonly unpushed: number;
  readonly version: number;
  readonly inFlight?: { readonly body: string; readonly version: number };
}

/** The device's profile. */
export async function deviceProfile(page: Page) {
  const entry = await idb<{ value: { id: string; username: string | null; server: string } } | undefined>(page, {
    kind: 'get',
    store: 'meta',
    key: 'profile',
  });
  return entry?.value;
}

/** The device's record of one profile and game. */
export function deviceRecord(page: Page, profileId: string, gameId: string): Promise<DeviceRecord | undefined> {
  return idb(page, { kind: 'get', store: 'records', key: [profileId, gameId] });
}

/** Deletes the device's record of one profile and game, as an evicted store would lose it. */
export function deleteDeviceRecord(page: Page, profileId: string, gameId: string): Promise<void> {
  return idb(page, { kind: 'delete', store: 'records', key: [profileId, gameId] });
}

/** The set-aside saves of one profile and game. */
export function setAsideSaves(
  page: Page,
  profileId: string,
  gameId: string,
): Promise<{ data: unknown; reason: string }[]> {
  return idb(page, { kind: 'index', store: 'setAside', index: '[profileId+gameId]', key: [profileId, gameId] });
}

/** The `tohe_saves.saves` row of one profile and game, or `undefined`. */
export async function serverRow(backend: Backend, profileId: string, gameId: string) {
  const rows = await backend.query<{
    profile_id: string;
    game_id: string;
    revision: string;
    data: string;
    bytes: number;
  }>(
    'select profile_id, game_id, revision, data, bytes, updated_at from tohe_saves.saves where profile_id = $1 and game_id = $2',
    [profileId, gameId],
  );
  return rows[0];
}

/**
 * Gives a profile a save on the server, as another device of the player would have left it. Before the game's first
 * opening here: the hub then starts the game from it.
 */
export async function seedSave(backend: Backend, profileId: string, gameId: string, save: unknown): Promise<void> {
  const data = JSON.stringify(save);
  await backend.query(
    'insert into tohe_saves.saves (profile_id, game_id, revision, data, bytes, updated_at) values ($1, $2, 1, $3, $4, now())',
    [profileId, gameId, data, Buffer.byteLength(data)],
  );
}

/** A Google account, as the mock provider has them: any username is its own subject. */
export function newSubject(): string {
  return `e2e-${randomBytes(6).toString('hex')}`;
}

/**
 * What the person does at the mock provider (ADR-0012 §8): types the account's name on its login form and submits;
 * the provider sends the browser back to /play/auth, and the hub lands on the shelf, or where `lands` says.
 */
export async function loginAtProvider(
  page: Page,
  subject: string,
  lands: RegExp | string = /\/play\/?$/,
): Promise<void> {
  await page.locator('input[name="username"]').fill(subject);
  await page.locator('input[type="submit"]').click();
  await expect(page).toHaveURL(lands);
}

export interface Joined {
  readonly id: string;
  readonly username: string;
  readonly server: 'created';
  /** The account at the provider. */
  readonly subject: string;
}

/**
 * Lets a new player in through `/play/join#invite=<code>`: an invite from the owner's commands, a username, the
 * provider's login with a new account, then the game list. Returns the profile the device holds, and its account.
 */
export async function join(page: Page, backend: Backend, username = newUsername()): Promise<Joined> {
  const invite = await backend.owner.createInvite({ label: 'e2e' });
  await page.goto(url(`join#invite=${invite.code.replaceAll('-', '')}`));
  await page.getByLabel('Name', { exact: true }).fill(username);
  await expect(page.getByText('This name is free.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  const subject = newSubject();
  await loginAtProvider(page, subject);
  const profile = await deviceProfile(page);
  expect(profile).toMatchObject({ username, server: 'created' });
  return { ...(profile as { id: string; username: string; server: 'created' }), subject };
}

/** Signs this browser in with an account that holds a profile: `/play/join`, the button, the provider's login. */
export async function signInAs(page: Page, subject: string, lands?: string): Promise<void> {
  await page.goto(url('join'));
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await loginAtProvider(page, subject, lands);
}
