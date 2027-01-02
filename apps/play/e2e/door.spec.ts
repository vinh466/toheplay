// The door (ADR-0022) and the language (ADR-0023): what a stranger sees, a link that ends in its game, invites made in
// the hub, and a game switched to Vietnamese from inside it.
import type { Page } from '@playwright/test';
import {
  deviceProfile,
  deviceRecord,
  expect,
  join,
  loginAtProvider,
  newSubject,
  newUsername,
  signInAs,
  test,
  url,
} from './support.ts';

const frame = (page: Page) => page.frameLocator('iframe.game-frame');

test('a stranger sees the name and the sign-in on every path, and is told no more after it', async ({ page }) => {
  for (const path of ['', 'hello', 'invite', 'no/such/page']) {
    await page.goto(url(path));
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(page.locator('main')).toHaveText(/^Tò He\s*Sign in with Google$/);
  }
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await loginAtProvider(page, newSubject(), url('auth'));
  await expect(page.getByRole('heading', { name: 'This page is not available' })).toBeVisible();
  expect(await deviceProfile(page)).toBeUndefined();
  await page.getByRole('link', { name: 'Use another account' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('a player makes an invite to one game, a friend comes in by it and lands there, and later links do too', async ({
  page,
  backend,
  browser,
}) => {
  const host = await join(page, backend);
  await page.getByRole('link', { name: 'Invite' }).click();
  await page.getByRole('radio', { name: 'Hello', exact: true }).check();
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByText('Only for friends who already have an account.')).toBeVisible();
  const plain = await page.getByLabel('Invite link').inputValue();
  expect(plain).toBe(url('hello'));

  await backend.owner.setCanInvite(host.username, true);
  await page.reload();
  await page.getByRole('radio', { name: 'Hello', exact: true }).check();
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByText('For one new person, within 7 days.', { exact: false })).toBeVisible();
  const link = await page.getByLabel('Invite link').inputValue();
  expect(link).toMatch(/\/play\/hello#invite=[0-9A-Z]{20}$/);

  const subject = newSubject();
  const friend = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    const first = await friend.newPage();
    await first.goto(link);
    await expect(first.getByRole('heading', { name: 'You are invited to Tò He' })).toBeVisible();
    await first.getByLabel('Name', { exact: true }).fill(newUsername());
    await expect(first.getByText('This name is free.')).toBeVisible();
    await first.getByRole('button', { name: 'Continue with Google' }).click();
    await loginAtProvider(first, subject, url('hello'));
    await expect(frame(first).locator('#tap')).toBeEnabled();
  } finally {
    await friend.close();
  }

  // The same friend on another device, by a link without an invite.
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    const second = await other.newPage();
    await second.goto(plain);
    await second.getByRole('button', { name: 'Sign in with Google' }).click();
    await loginAtProvider(second, subject, url('hello'));
    await expect(frame(second).locator('#tap')).toBeEnabled();
    // Signing in with no game named goes to the shelf.
    await second.goto(url('me'));
    await second.getByRole('button', { name: 'Sign out' }).click();
    await signInAs(second, subject);
  } finally {
    await other.close();
  }
});

test('one link lets in as many new people as its maker chose, and no more', async ({ page, backend, browser }) => {
  const host = await join(page, backend);
  await backend.owner.setCanInvite(host.username, true);
  await page.goto(url('invite'));
  const people = page.getByLabel('New people it lets in');
  await expect(people).toHaveValue('1');
  // The browser itself refuses a number the server would.
  await people.fill('21');
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(people).toBeVisible();
  await people.fill('2');
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByText('For 2 new people, within 7 days.', { exact: false })).toBeVisible();
  const link = await page.getByLabel('Invite link').inputValue();

  for (const isIn of [true, true, false]) {
    const friend = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const joining = await friend.newPage();
      await joining.goto(link);
      await joining.getByLabel('Name', { exact: true }).fill(newUsername());
      if (isIn) {
        await expect(joining.getByText('This name is free.')).toBeVisible();
        await joining.getByRole('button', { name: 'Continue with Google' }).click();
        await loginAtProvider(joining, newSubject());
      } else {
        await expect(joining.getByText('This invite link no longer works.', { exact: false })).toBeVisible();
      }
    } finally {
      await friend.close();
    }
  }
});

test('a player invites a friend from inside each game, and is back in it after', async ({ page, backend }) => {
  const host = await join(page, backend);
  await backend.owner.setCanInvite(host.username, true);
  const game = frame(page);
  const sheet = page.getByRole('dialog');

  await page.goto(url('tap-merge'));
  await game.getByRole('button', { name: 'Invite a friend' }).click();
  await expect(sheet.getByRole('heading', { name: 'Invite a friend to Tap Merge' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Make a link' }).click();
  await expect(sheet.getByText('For one new person, within 7 days.', { exact: false })).toBeVisible();
  expect(await sheet.getByLabel('Invite link').inputValue()).toMatch(/\/play\/tap-merge#invite=[0-9A-Z]{20}$/);
  await sheet.getByRole('button', { name: 'Back to the game' }).click();
  await expect(sheet).toHaveCount(0);
  await game.locator('#play').click();
  await expect(game.locator('#board')).toBeVisible();

  await page.goto(url('hex-defense'));
  await game.getByRole('button', { name: 'Pause' }).click({ timeout: 20_000 });
  await game.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(sheet.getByRole('heading', { name: 'Invite a friend to Hex Defense' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  // "Back" closes the sheet, and the game stays where it was.
  await game.getByRole('button', { name: 'Invite', exact: true }).click();
  await expect(sheet).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(url('hex-defense'));
  await game.getByRole('button', { name: 'Go on' }).click();
  await expect(game.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('a game switched to Vietnamese goes on from its save, and the next game is in Vietnamese too', async ({
  page,
  backend,
}) => {
  const { id } = await join(page, backend);
  await page.goto(url('tap-merge'));
  const game = frame(page);
  const grid = async () => JSON.stringify((await deviceRecord(page, id, 'tap-merge'))?.data);
  await expect.poll(grid).toContain('grid');
  const before = await grid();
  await game.getByRole('button', { name: 'Options' }).click();
  await game.getByRole('button', { name: 'Tiếng Việt' }).click();
  await expect(game.getByRole('button', { name: 'Tuỳ chọn' })).toBeVisible();
  // A game's name is English in both languages.
  await expect(game.getByRole('heading', { name: 'Tap Merge' })).toBeVisible();
  expect(await grid()).toBe(before);
  await expect(page.getByText('Your newest save is here.')).toHaveCount(0);

  await page.goto(url('hex-defense'));
  // Hex Defense shows a new player the board at once.
  await game.getByRole('button', { name: 'Tạm dừng' }).click({ timeout: 20_000 });
  await game.getByRole('button', { name: 'Cài đặt' }).click();
  await game.getByRole('button', { name: /^Ngôn ngữ: Tiếng Việt/ }).click();
  await expect(game.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 20_000 });
});
