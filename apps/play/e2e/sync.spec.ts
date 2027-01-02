// M0's end-to-end proof (packet K5b, B11): a save made offline in the hub reaches PostgreSQL after reconnecting, and
// the rest of sync's path in real browsers, against a real API and database. It reads the device's data from IndexedDB
// directly, makes invites with the owner's commands' logic and signs in at the mock provider, so it also runs against a
// deployed stack
// (TOHE_E2E_BASE_URL, TOHE_E2E_DATABASE_URL, TOHE_E2E_IDENTITY_CODE_KEY; harness.ts).
import type { BrowserContext, Page } from '@playwright/test';
import { gameFolders } from '../../../scripts/games.ts';
import { PUSH_SPACING_MS } from '../src/sync/numbers.ts';
import { repoRoot } from './stack.ts';
import {
  type Backend,
  deleteDeviceRecord,
  deviceProfile,
  deviceRecord,
  expect,
  join,
  loginAtProvider,
  newUsername,
  seedSave,
  serverRow,
  setAsideSaves,
  signInAs,
  test,
  url,
  watchCsp,
} from './support.ts';

const tapButton = (page: Page) => page.frameLocator('iframe.game-frame').locator('#tap');

/** Opens /play/hello and waits until the game takes taps. */
async function openHello(page: Page): Promise<void> {
  await page.goto(url('hello'));
  await expect(tapButton(page)).toBeEnabled();
}

/** Waits until `tohe_saves.saves` holds the profile's hello save with this many taps. */
async function expectRow(backend: Backend, profileId: string, taps: number) {
  await expect
    .poll(async () => {
      const row = await serverRow(backend, profileId, 'hello');
      return row && (JSON.parse(row.data) as { taps?: number }).taps;
    })
    .toBe(taps);
  return serverRow(backend, profileId, 'hello');
}

async function newContext(context: BrowserContext): Promise<BrowserContext> {
  const browser = context.browser();
  if (!browser) throw new Error('no browser');
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  await watchCsp(other);
  return other;
}

test('(1) a save made offline in the hub reaches PostgreSQL after reconnecting', async ({ page, context, backend }) => {
  const profile = await join(page, backend);
  await openHello(page);
  await context.setOffline(true);
  await tapButton(page).click();
  await expect.poll(() => deviceRecord(page, profile.id, 'hello')).toMatchObject({ data: { taps: 1 }, unpushed: 1 });
  expect(await serverRow(backend, profile.id, 'hello')).toBeUndefined();
  await context.setOffline(false);
  const row = await expectRow(backend, profile.id, 1);
  expect(row).toMatchObject({ profile_id: profile.id, game_id: 'hello', revision: '1' });
  await expect.poll(() => deviceRecord(page, profile.id, 'hello')).toMatchObject({ base: 1, unpushed: 0 });
  // The row, for the record of the run.
  console.log(`tohe_saves.saves row: ${JSON.stringify(row)}`);
});

test("(3) a device that lost its record gets the server's save from the pull before play", async ({
  page,
  backend,
}) => {
  const profile = await join(page, backend);
  await openHello(page);
  await tapButton(page).click();
  await expectRow(backend, profile.id, 1);
  await expect.poll(() => deviceRecord(page, profile.id, 'hello')).toMatchObject({ unpushed: 0 });
  // Off the game's route, the record goes; the profile stays. A write the game's page or the hub left in flight may
  // land after the delete, so the delete is repeated until it holds. (Not on a static file: a browser's own viewer of
  // an image or a text file uses inline styles, which the players' host's policy reports.)
  await page.goto(url(''));
  await expect
    .poll(async () => {
      await deleteDeviceRecord(page, profile.id, 'hello');
      return deviceRecord(page, profile.id, 'hello');
    })
    .toBeUndefined();
  await openHello(page);
  await expect(tapButton(page)).toHaveText('1');
  expect(await deviceRecord(page, profile.id, 'hello')).toMatchObject({ data: { taps: 1 }, base: 1, unpushed: 0 });
});

test("(4) a second browser that signs in with the same account starts from the first one's save", async ({
  page,
  context,
  backend,
}) => {
  const profile = await join(page, backend);
  await openHello(page);
  await tapButton(page).click();
  await expectRow(backend, profile.id, 1);

  const other = await newContext(context);
  try {
    const second = await other.newPage();
    await signInAs(second, profile.subject);
    expect(await deviceProfile(second)).toMatchObject({ id: profile.id, username: profile.username });
    await openHello(second);
    await expect(tapButton(second)).toHaveText('1');
  } finally {
    await other.close();
  }
});

test('(8) a new device gets every save of the profile in one pass, before any game is opened', async ({
  page,
  context,
  backend,
}) => {
  const profile = await join(page, backend);
  const games = gameFolders(repoRoot);
  for (const game of games) await seedSave(backend, profile.id, game, { of: game });

  const other = await newContext(context);
  try {
    const second = await other.newPage();
    const failures: string[] = [];
    second.on('console', (line) => /^play: .*(failed|did not finish)/.test(line.text()) && failures.push(line.text()));
    await signInAs(second, profile.subject);
    for (const game of games)
      await expect
        .poll(() => deviceRecord(second, profile.id, game))
        .toMatchObject({ data: { of: game }, base: 1, unpushed: 0 });
    // A write outside its transaction arrives too, and says so only here (src/store/dexie.ts).
    expect(failures).toEqual([]);
  } finally {
    await other.close();
  }
});

test('(6) signing out from /play/me sends the device to /play/join; signing in again brings the profile and its save back', async ({
  page,
  backend,
}) => {
  const profile = await join(page, backend);
  await openHello(page);
  await tapButton(page).click();
  await expectRow(backend, profile.id, 1);
  const before = await backend.query<{ n: string }>(
    'select count(*) as n from tohe_identity.devices where profile_id = $1',
    [profile.id],
  );
  expect(Number(before[0]?.n)).toBe(1);

  await page.goto(url('me'));
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(url('join'));
  expect(await deviceProfile(page)).toBeUndefined();
  const after = await backend.query<{ n: string }>(
    'select count(*) as n from tohe_identity.devices where profile_id = $1',
    [profile.id],
  );
  expect(Number(after[0]?.n)).toBe(0);
  // The gate holds: a game's page shows /play/join.
  await page.goto(url('hello'));
  await expect(page).toHaveURL(url('join'));

  // It was hello that was asked for, so there the sign-in ends (ADR-0022).
  await signInAs(page, profile.subject, url('hello'));
  expect(await deviceProfile(page)).toMatchObject({ id: profile.id, server: 'created' });
  await openHello(page);
  await expect(tapButton(page)).toHaveText('1');
});

// Playwright's route does not see requests that pass through a service worker in WebKit (its docs: block workers when
// routing). These tests cut or hold the API with page.route, and the hub's worker (K5c) is not what they test, so their
// pages run without workers; (1), (3), (4) and (6), and e2e/offline.spec.ts, keep them.
test.describe('with the API cut by page.route', () => {
  test.use({ serviceWorkers: 'block' });

  test('(2) a push with no answer is retried after a reload, once the API answers again', async ({ page, backend }) => {
    await page.clock.install();
    const profile = await join(page, backend);
    await openHello(page);
    await page.route('**/api/**', (route) => route.abort());
    await tapButton(page).click();
    // The push left and got no answer: its body is kept for the retry (rule 11).
    await expect.poll(async () => (await deviceRecord(page, profile.id, 'hello'))?.inFlight?.version).toBe(1);
    await page.reload();
    await expect(tapButton(page)).toHaveText('1');
    // While the API is cut, the server holds nothing newer than the push's own body. It may hold that body: the
    // reload hides the page, and the hidden flush (rule 5) sends the in-flight push again with `keepalive`, which
    // Chromium sometimes lets past `page.route` (it failed about 1 run in 10 on main, 2026-12-19). The same body at
    // the same revision is the retry this test is about, so either way is right; what follows proves the reloaded page
    // gets its answer.
    const early = await serverRow(backend, profile.id, 'hello');
    if (early !== undefined) expect(early).toMatchObject({ revision: '1', data: expect.stringContaining('"taps":1') });
    await page.unroute('**/api/**');
    // Only the clock of the push's spacing and back-off moves.
    await page.clock.fastForward(PUSH_SPACING_MS);
    await expectRow(backend, profile.id, 1);
    await expect.poll(() => deviceRecord(page, profile.id, 'hello')).toMatchObject({ base: 1, unpushed: 0 });
  });

  test('(5) a device holding C with an unpushed save signs in as A: C’s save is set aside', async ({
    page,
    context,
    backend,
  }) => {
    // A, on another device.
    const other = await newContext(context);
    const usernameA = newUsername();
    let profileA: { id: string; subject: string };
    try {
      profileA = await join(await other.newPage(), backend, usernameA);
    } finally {
      await other.close();
    }
    // C, with a save made offline that the API never got.
    const profileC = await join(page, backend);
    await openHello(page);
    await page.route('**/api/saves/**', (route) => route.abort());
    await context.setOffline(true);
    await tapButton(page).click();
    await expect.poll(() => deviceRecord(page, profileC.id, 'hello')).toMatchObject({ data: { taps: 1 }, unpushed: 1 });
    await context.setOffline(false);

    await page.goto(url('join'));
    await expect(page.getByText('Saves not sent yet, 1 of them', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await loginAtProvider(page, profileA.subject);
    expect(await deviceProfile(page)).toMatchObject({ id: profileA.id, username: usernameA, server: 'created' });
    expect(await setAsideSaves(page, profileC.id, 'hello')).toMatchObject([
      { data: { taps: 1 }, reason: 'switched-profile' },
    ]);
    expect(await deviceRecord(page, profileC.id, 'hello')).toBeUndefined();
    // C's save never becomes A's. (Whether the server got it as C's is not this test's point: leaving the game's page
    // flushes it with a keepalive request (rule 5), which page.route cannot stop once the page unloads.)
    expect(await serverRow(backend, profileA.id, 'hello')).toBeUndefined();
  });

  test("(7) the hub strips the redirect's query from its address at once", async ({ page, backend }) => {
    const profile = await join(page, backend);
    await page.goto(url('join'));
    // Hold the finish, so the page is caught while it signs in.
    let release: () => void = () => {};
    const held = new Promise<void>((done) => {
      release = done;
    });
    await page.route('**/api/identity/sign-in/finish', async (route) => {
      await held;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await page.locator('input[name="username"]').fill(profile.subject);
    await page.locator('input[type="submit"]').click();
    await expect(page.getByText('Signing in…')).toBeVisible();
    expect(page.url()).toBe(url('auth'));
    expect(await page.evaluate(() => location.search)).toBe('');
    release();
    await expect(page).toHaveURL(/\/play\/?$/);
    await page.unroute('**/api/identity/sign-in/finish');
  });
});
