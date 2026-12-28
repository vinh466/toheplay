// Chạm Ghép on the hub (packet tap-merge): from the shelf to the board, moves by finger and by keys, on without a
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
  await page.getByRole('link', { name: /Chạm Ghép/ }).click();
  await expect(page).toHaveURL(url(ID));
  const game = frame(page);
  await expect(game.locator('#board')).toBeVisible();
  // A new player learns from the board: no menu first.
  await expect(game.getByText('Chạm một khối có khối giống nó ở cạnh.')).toBeVisible();
  await expect.poll(() => moves(page)).toBe(0);

  await playByKeys(page);
  await settled(page);
  await playByKeys(page);
  await settled(page);
  await expect(game.getByRole('img', { name: /Mục tiêu: ghép ra khối 4K/ })).toBeVisible();
  await expectSynced(page, backend);

  await context.setOffline(true);
  await playByKeys(page);
  await settled(page);
  await game.getByRole('button', { name: 'Tuỳ chọn' }).click();
  await game.getByRole('button', { name: 'Màu khối' }).click();
  await game.getByText('Neon').click();
  await game.getByRole('button', { name: 'Xong' }).click();
  await expect.poll(async () => (await kept(page))?.palette).toBe('neon');
  const offline = await kept(page);
  expect(offline?.games.classic.moves).toBe(3);

  await context.setOffline(false);
  await expectSynced(page, backend);

  // Coming back finds the same board, colours included.
  await page.reload();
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

  await game.getByRole('button', { name: 'Tuỳ chọn' }).click();
  await game.getByRole('button', { name: 'Ván mới' }).click();
  await expect(game.getByRole('dialog', { name: 'Bỏ ván này?' })).toBeVisible();
  await game.getByRole('button', { name: 'Quay lại' }).click();
  expect(await moves(page)).toBe(1);
  await game.getByRole('button', { name: 'Tuỳ chọn' }).click();
  await game.getByRole('button', { name: 'Ván mới' }).click();
  await game.getByRole('button', { name: 'Chơi ván mới' }).click();
  await expect.poll(() => moves(page)).toBe(0);
});
