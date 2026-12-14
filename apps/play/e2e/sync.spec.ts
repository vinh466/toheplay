// M0's end-to-end proof (packet K5b, B11): a save made offline in the hub reaches PostgreSQL after reconnecting, and
// the rest of sync's path in real browsers, against a real API and database. It reads the device's data from IndexedDB
// directly and makes codes with the owner's commands' logic, so it also runs against a deployed stack
// (TOHE_E2E_BASE_URL, TOHE_E2E_DATABASE_URL, TOHE_E2E_IDENTITY_CODE_KEY; harness.ts).
import type { BrowserContext, Page } from '@playwright/test';
import { PUSH_SPACING_MS } from '../src/sync/numbers.ts';
import {
  type Backend,
  deleteDeviceRecord,
  deviceProfile,
  deviceRecord,
  expect,
  join,
  newUsername,
  serverRow,
  setAsideSaves,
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

test("(4) a link code from /play/me puts the profile on another device, which starts from the first one's save", async ({
  page,
  context,
  backend,
}) => {
  const profile = await join(page, backend);
  await openHello(page);
  await tapButton(page).click();
  await expectRow(backend, profile.id, 1);
  await page.goto(url('me'));
  await page.getByRole('button', { name: 'Mã liên kết' }).click();
  const code = await page.locator('.link-code').getAttribute('data-code');
  expect(code).toMatch(/^[0-9A-Z]{10}$/);
  await expect(page.locator('code.link')).toHaveText(`${new URL(page.url()).origin}/play/join#link=${code}`);

  const other = await newContext(context);
  try {
    const second = await other.newPage();
    await second.goto(url(`join#link=${code}`));
    await expect(second).toHaveURL(url('join'));
    await second.getByRole('button', { name: 'Đồng ý' }).click();
    await expect(second).toHaveURL(/\/play\/?$/);
    expect(await deviceProfile(second)).toMatchObject({ id: profile.id, username: profile.username });
    await openHello(second);
    await expect(tapButton(second)).toHaveText('1');
  } finally {
    await other.close();
  }
});

// Playwright's route does not see requests that pass through a service worker in WebKit (its docs: block workers when
// routing). These tests cut the API with page.route, and the hub's worker (K5c) is not what they test, so their pages
// run without workers; (1), (3) and (4), and e2e/offline.spec.ts, keep them.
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
    // Nothing reached the server while the API was cut; checked before the API answers again, because the reloaded
    // page may retry at once.
    expect(await serverRow(backend, profile.id, 'hello')).toBeUndefined();
    await page.unroute('**/api/**');
    // Only the clock of the push's spacing and back-off moves.
    await page.clock.fastForward(PUSH_SPACING_MS);
    await expectRow(backend, profile.id, 1);
    await expect.poll(() => deviceRecord(page, profile.id, 'hello')).toMatchObject({ base: 1, unpushed: 0 });
  });

  test('(5) a device holding C with an unpushed save takes A by a link code: C’s save is set aside', async ({
    page,
    context,
    backend,
  }) => {
    // A, on another device.
    const other = await newContext(context);
    const usernameA = newUsername();
    let profileA: { id: string };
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

    const recovery = await backend.owner.recover(usernameA);
    if (!recovery) throw new Error('no recovery code');
    await page.goto(url(`join#link=${recovery.code.replaceAll('-', '')}`));
    await expect(page.getByText('1 bản lưu chưa đồng bộ.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Đồng ý' }).click();
    await expect(page).toHaveURL(/\/play\/?$/);
    expect(await deviceProfile(page)).toMatchObject({ id: profileA.id, username: usernameA, server: 'created' });
    expect(await setAsideSaves(page, profileC.id, 'hello')).toMatchObject([
      { data: { taps: 1 }, reason: 'switched-profile' },
    ]);
    expect(await deviceRecord(page, profileC.id, 'hello')).toBeUndefined();
    // C's save never becomes A's. (Whether the server got it as C's is not this test's point: leaving the game's page
    // flushes it with a keepalive request (rule 5), which page.route cannot stop once the page unloads.)
    expect(await serverRow(backend, profileA.id, 'hello')).toBeUndefined();
  });
});
