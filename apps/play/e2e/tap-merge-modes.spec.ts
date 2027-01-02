// Tap Merge's three ways of playing (packet tap-merge-modes): a game left in one is still there after the others, after a
// reload, and on another device.
import type { Page } from '@playwright/test';
import { PUSH_SPACING_MS } from '../src/sync/numbers.ts';
import { deviceRecord, expect, join, seedSave, serverRow, signInAs, test, url, watchCsp } from './support.ts';
import { dailyNearlyDone, levelNearlyDone, today } from './tap-merge-saves.ts';

const ID = 'tap-merge';

interface Game {
  readonly grid: number[];
  readonly moves: number;
  readonly level: string | null;
}
interface Kept {
  readonly last: string;
  readonly games: Readonly<Record<'classic' | 'journey' | 'daily', Game | null>>;
}

test('a game left in one way of playing waits there, through a reload and on another device', async ({
  page,
  context,
  backend,
}) => {
  // It waits for the hub's spaced pushes.
  test.slow();
  const profile = await join(page, backend);
  const kept = async (from: Page = page) => (await deviceRecord(from, profile.id, ID))?.data as Kept | undefined;
  const game = page.frameLocator('iframe.game-frame');
  const board = game.locator('#board');
  const button = (name: string | RegExp) => game.getByRole('button', { name });

  /** Taps blocks with the keys until one merges: the aim walks along the bottom row, then up. */
  const move = async (mode: keyof Kept['games']) => {
    const before = (await kept())?.games[mode]?.moves ?? 0;
    await board.press('ArrowDown');
    for (const key of [
      '',
      'ArrowLeft',
      'ArrowDown',
      'ArrowRight',
      'ArrowDown',
      'ArrowRight',
      'ArrowUp',
      'ArrowRight',
    ]) {
      if (key) await board.press(key);
      await board.press('Enter');
      if (((await kept())?.games[mode]?.moves ?? 0) > before) break;
    }
    await expect.poll(async () => (await kept())?.games[mode]?.moves).toBe(before + 1);
    // The board takes the next key once the move has been shown.
    await page.waitForTimeout(1_200);
  };
  const openWays = async () => {
    await button('Options').click();
    await button('Way of playing').click();
    await expect(game.getByRole('dialog', { name: 'Way of playing' })).toBeVisible();
  };

  await page.goto(url(ID));
  await game.locator('#play').click();
  await expect.poll(async () => (await kept())?.last).toBe('classic');
  await move('classic');
  const classic = (await kept())?.games.classic;

  await openWays();
  await button('Choose a level').click();
  await button(/^Chapter 1, level 1,/).click();
  await expect(game.getByText('3 stars within 20 taps, 2 stars within 30.')).toBeVisible();
  await button('Play this level').click();
  await expect(game.getByRole('img', { name: /Goal: make a 256/ })).toBeVisible();
  await move('journey');
  const journey = (await kept())?.games.journey;
  expect(journey?.level).toBe('c1-1');

  await openWays();
  await button("Play today's board").click();
  await expect(game.getByText('Tap 0/120')).toBeVisible();
  await move('daily');

  // The three games are still there, each as it was left.
  const all = await kept();
  expect(all?.games).toMatchObject({ classic, journey, daily: { moves: 1 } });

  // The game opens in the way it was left.
  await page.reload();
  await game.getByRole('button', { name: /^Keep playing\s*Daily/ }).click();
  await expect(game.getByText('Tap 1/120')).toBeVisible();
  expect((await kept())?.games).toEqual(all?.games);

  await expect
    .poll(
      async () => {
        const row = await serverRow(backend, profile.id, ID);
        return row && (JSON.parse(row.data) as Kept).games;
      },
      { timeout: PUSH_SPACING_MS + 10_000 },
    )
    .toEqual(all?.games);
  const browser = context.browser();
  if (!browser) throw new Error('no browser');
  const other = await browser.newContext({ ignoreHTTPSErrors: true });
  await watchCsp(other);
  try {
    const second = await other.newPage();
    await signInAs(second, profile.subject);
    await second.goto(url(ID));
    await second.frameLocator('iframe.game-frame').locator('#play').click();
    await expect(second.frameLocator('iframe.game-frame').getByText('Tap 1/120')).toBeVisible();
    expect((await kept(second))?.games).toEqual(all?.games);
  } finally {
    await other.close();
  }
});

/** Taps the bottom row, the only one that merges on the boards of tap-merge-saves.ts. */
async function lastTap(page: Page): Promise<void> {
  const board = page.frameLocator('iframe.game-frame').locator('#board');
  await expect(board).toBeVisible();
  for (let i = 0; i < 7; i++) await board.press('ArrowDown');
  await board.press('Enter');
}

test('a finished level says its stars, leads on, and takes no more moves', async ({ page, backend }) => {
  const profile = await join(page, backend);
  await seedSave(backend, profile.id, ID, levelNearlyDone());
  await page.goto(url(ID));
  const game = page.frameLocator('iframe.game-frame');
  await game.locator('#play').click();
  await expect(game.getByText('Tap 18/20')).toBeVisible();
  await lastTap(page);

  const card = game.getByRole('dialog', { name: 'Chapter 1, level 1 done!' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('img', { name: '3 stars' })).toBeVisible();
  const kept = async () =>
    (await deviceRecord(page, profile.id, ID))?.data as Kept & { levels: Record<string, number> };
  expect((await kept()).levels).toEqual({ 'c1-1': 3, 'c1-2': 2 });
  expect((await kept()).games.journey).toBeNull();

  // The ways of playing go back to the card, which cannot be dismissed.
  await card.getByRole('button', { name: 'Play another way' }).click();
  await page.keyboard.press('Escape');
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(card).toBeVisible();

  await card.getByRole('button', { name: 'Next level' }).click();
  await expect(game.getByText('Tap 0/30')).toBeVisible();
  await expect.poll(async () => (await kept()).games.journey?.level).toBe('c1-2');
  await expect(game.locator('#board')).toBeFocused();
});

test('a day is stamped after its last tap', async ({ page, backend }) => {
  const profile = await join(page, backend);
  const day = today();
  await seedSave(backend, profile.id, ID, dailyNearlyDone(day));
  await page.goto(url(ID));
  const game = page.frameLocator('iframe.game-frame');
  await game.locator('#play').click();
  await expect(game.getByText('Tap 119/120')).toBeVisible();
  await lastTap(page);

  const card = game.getByRole('dialog', { name: 'Stamped!' });
  await expect(card.getByRole('img', { name: '2 stars' })).toBeVisible();
  const kept = (await deviceRecord(page, profile.id, ID))?.data as { days: Record<string, number> };
  expect(kept.days).toEqual({ [day]: 2 });
});
