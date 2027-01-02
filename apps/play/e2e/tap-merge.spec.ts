// Tap Merge on the hub (packet tap-merge): from the shelf to the board, moves by finger and by keys, on without a
// network, and back with the save on the server. The board is a canvas, so the test reads the game from its save.
import type { Page } from '@playwright/test';
import { PUSH_SPACING_MS } from '../src/sync/numbers.ts';
import { type Backend, deviceProfile, deviceRecord, expect, join, serverRow, test, url } from './support.ts';

const ID = 'tap-merge';
const [COLS, ROWS] = [5, 7];

interface Kept {
  readonly palette: string;
  readonly games: { readonly classic: { readonly grid: number[]; readonly moves: number; readonly score: number } };
}

const frame = (page: Page) => page.frameLocator('iframe.game-frame');

async function profileId(page: Page): Promise<string> {
  const profile = await deviceProfile(page);
  if (!profile) throw new Error('no profile on this device');
  return profile.id;
}

async function kept(page: Page): Promise<Kept | undefined> {
  return (await deviceRecord(page, await profileId(page), ID))?.data as Kept | undefined;
}

const moves = async (page: Page) => (await kept(page))?.games.classic.moves;

/** A block with an equal one beside it, in the same row or column. Row 0 is the bottom one. */
function mergeable({ games }: Kept): { col: number; row: number } {
  const { grid } = games.classic;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const exp = grid[row * COLS + col];
      const right = col + 1 < COLS && grid[row * COLS + col + 1] === exp;
      if (right || (row + 1 < ROWS && grid[(row + 1) * COLS + col] === exp)) return { col, row };
    }
  }
  throw new Error('no two equal blocks side by side');
}

/** Plays a move with the keys: the aim starts on the middle block (column 2, row 3). */
async function playByKeys(page: Page): Promise<void> {
  const before = (await kept(page)) as Kept;
  const { col, row } = mergeable(before);
  const board = frame(page).locator('#board');
  // Once to show the aim; the previous move took it away.
  await board.press('ArrowUp');
  for (let i = 2; i < col; i++) await board.press('ArrowRight');
  for (let i = 2; i > col; i--) await board.press('ArrowLeft');
  for (let i = 3; i < row; i++) await board.press('ArrowUp');
  for (let i = 3; i > row; i--) await board.press('ArrowDown');
  await board.press('Enter');
  await expect.poll(() => moves(page)).toBe(before.games.classic.moves + 1);
}

/** Waits until the last move has been shown: the HUD then says the score that was kept. */
async function settled(page: Page): Promise<void> {
  const score = (await kept(page))?.games.classic.score ?? 0;
  await expect
    .poll(async () => (await frame(page).locator('.tohe-stat-value').first().textContent())?.replaceAll(/\D/g, ''))
    .toBe(String(score));
  // The board takes the next move a moment after the score is whole.
  await page.waitForTimeout(600);
}

async function expectSynced(page: Page, backend: Backend): Promise<void> {
  const id = await profileId(page);
  const local = await kept(page);
  // The hub spaces its pushes, so the last move may wait for its turn.
  await expect
    .poll(
      async () => {
        const row = await serverRow(backend, id, ID);
        return row && JSON.parse(row.data);
      },
      { timeout: PUSH_SPACING_MS + 10_000 },
    )
    .toEqual(local);
}

test('from the shelf, offline and back, with the save synced', async ({ page, context, backend }) => {
  // It waits for the hub's spaced pushes twice.
  test.slow();
  await join(page, backend);
  await page.goto(url(''));
  await page.getByRole('link', { name: /Tap Merge/ }).click();
  await expect(page).toHaveURL(url(ID));
  const game = frame(page);
  // Its own first screen, without the hub's bar.
  await expect(page.locator('header.bar')).toHaveCount(0);
  await expect(game.getByRole('heading', { name: 'Tap Merge' })).toBeVisible();
  await game.getByRole('button', { name: /^Play/ }).click();
  await expect(game.getByText('Tap a block that touches one like it.')).toBeVisible();
  await expect.poll(() => moves(page)).toBe(0);

  await playByKeys(page);
  await settled(page);
  await playByKeys(page);
  await settled(page);
  await expect(game.getByRole('img', { name: /Goal: make a 4K/ })).toBeVisible();
  await expectSynced(page, backend);

  await context.setOffline(true);
  await playByKeys(page);
  await settled(page);
  await game.getByRole('button', { name: 'Options' }).click();
  await game.getByRole('button', { name: 'Block colours' }).click();
  await game.getByText('Neon').click();
  await game.getByRole('button', { name: 'Done' }).click();
  await expect.poll(async () => (await kept(page))?.palette).toBe('neon');
  const offline = await kept(page);
  expect(offline?.games.classic.moves).toBe(3);

  await context.setOffline(false);
  await expectSynced(page, backend);

  // Coming back finds the same board, colours included.
  await page.reload();
  await game.getByRole('button', { name: /^Keep playing/ }).click();
  await expect(game.locator('#board')).toBeVisible();
  await expect(game.locator('.tohe-stat-value').first()).toBeVisible();
  await settled(page);
  expect(await kept(page)).toEqual(offline);
});

test('a finger merges a block, and a new game asks first', async ({ page, backend }) => {
  await join(page, backend);
  await page.goto(url(ID));
  const game = frame(page);
  const board = game.locator('#board');
  await game.locator('#play').click();
  await expect(board).toBeVisible();
  await expect.poll(() => moves(page)).toBe(0);
  const before = (await kept(page)) as Kept;
  const { col, row } = mergeable(before);
  const box = await board.boundingBox();
  if (!box) throw new Error('the board has no box');
  // The board's place on its canvas (games/tap-merge/client/layout.ts).
  const cell = Math.floor(Math.min((box.width - 24) / COLS, (box.height - 24) / ROWS));
  const left = (box.width - cell * COLS) / 2;
  const top = 12 + (box.height - 24 - cell * ROWS) * 0.6;
  await board.click({ position: { x: left + (col + 0.5) * cell, y: top + (ROWS - row - 0.5) * cell } });
  await expect.poll(() => moves(page)).toBe(1);
  await settled(page);

  await game.getByRole('button', { name: 'Options' }).click();
  await game.getByRole('button', { name: 'New game' }).click();
  await expect(game.getByRole('dialog', { name: 'Leave this game?' })).toBeVisible();
  await game.getByRole('button', { name: 'Back' }).click();
  expect(await moves(page)).toBe(1);
  await game.getByRole('button', { name: 'Options' }).click();
  await game.getByRole('button', { name: 'New game' }).click();
  await game.getByRole('button', { name: 'Start a new game' }).click();
  await expect.poll(() => moves(page)).toBe(0);
});

test('"back" goes from a sheet to the board, the menu and the shelf; sound and language are in its options', async ({
  page,
  backend,
}) => {
  await join(page, backend);
  await page.goto(url(''));
  await page.getByRole('link', { name: /Tap Merge/ }).click();
  const game = frame(page);
  const back = () => page.evaluate(() => history.back());
  await game.getByRole('button', { name: 'Options' }).click();
  await game.getByRole('button', { name: 'Sound off' }).click();
  await expect(game.getByRole('button', { name: 'Sound on' })).toBeVisible();
  await expect(game.getByRole('button', { name: 'Tiếng Việt' })).toBeVisible();
  await back();
  await expect(game.getByRole('dialog')).toHaveCount(0);

  await game.locator('#play').click();
  await game.getByRole('button', { name: 'Options' }).click();
  await back();
  await expect(game.getByRole('dialog')).toHaveCount(0);
  await expect(game.locator('#board')).toBeVisible();
  await back();
  await expect(game.locator('#play')).toBeFocused();
  await expect(game.locator('#board')).toBeHidden();
  await back();
  await expect(page).toHaveURL(url(''));

  await page.getByRole('link', { name: 'Continue Tap Merge' }).click();
  await game.getByRole('button', { name: 'Leave the game' }).click();
  await expect(page).toHaveURL(url(''));
});
