// Thủ Thành on the hub (packet td-slice): from the shelf to the map, a tower and a wave by keys and by finger, on
// without a network, and back with the save on the server. The map is a 3D canvas, so the test reads the game from its
// save.
import type { Locator, Page } from '@playwright/test';
import { PUSH_SPACING_MS } from '../src/sync/numbers.ts';
import { deviceProfile, deviceRecord, expect, join, seedSave, serverRow, test, url } from './support.ts';

const ID = 'hex-defense';

interface Kept {
  readonly speed: number;
  readonly game: {
    readonly phase: string;
    readonly step: number;
    readonly gold: number[];
    readonly wave: number;
    readonly towers: { readonly q: number; readonly r: number; readonly kind: string; readonly level: number }[];
  } | null;
}

const frame = (page: Page) => page.frameLocator('iframe.game-frame');

async function profileId(page: Page): Promise<string> {
  const profile = await deviceProfile(page);
  if (!profile) throw new Error('no profile on this device');
  return profile.id;
}

const kept = async (page: Page) => (await deviceRecord(page, await profileId(page), ID))?.data as Kept | undefined;
const towers = async (page: Page) => (await kept(page))?.game?.towers.map(({ kind, level }) => `${kind} ${level}`);

test('from the shelf, a tower and a wave, offline and back, with the save synced', async ({
  page,
  context,
  backend,
}) => {
  // It waits for the hub's spaced pushes.
  test.slow();
  await join(page, backend);
  await page.goto(url(''));
  await page.getByRole('link', { name: /Thủ Thành/ }).click();
  await expect(page).toHaveURL(url(ID));
  const game = frame(page);
  const board = game.locator('#board');
  await expect(board).toBeVisible();

  // The keys: from the gate, the first grass cell to the right.
  await board.press('ArrowRight');
  await game.getByRole('button', { name: /^Cung/ }).click();
  await expect.poll(() => towers(page)).toEqual(['arrow 0']);
  await expect(game.getByText('Cung, cấp 1', { exact: true })).toBeVisible();
  await game.getByRole('button', { name: /^Nâng cấp/ }).click();
  await expect.poll(() => towers(page)).toEqual(['arrow 1']);
  expect((await kept(page))?.game?.gold).toEqual([40]);

  await game.getByRole('button', { name: 'Đóng' }).click();
  await context.setOffline(true);
  await game.getByRole('button', { name: 'Bắt đầu đợt 1' }).click();
  await expect(game.getByText('Đợt 1 đang tới.')).toBeVisible();
  await game.getByRole('button', { name: 'Tốc độ 1×' }).click();
  await game.getByRole('button', { name: 'Tốc độ 2×' }).click();
  await expect(game.getByRole('button', { name: 'Bắt đầu đợt 2' })).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await kept(page))?.game?.phase).toBe('ready');
  const offline = await kept(page);
  expect(offline?.game?.wave).toBe(1);
  expect(offline?.speed).toBe(3);

  await context.setOffline(false);
  const id = await profileId(page);
  await expect
    .poll(
      async () => {
        const row = await serverRow(backend, id, ID);
        return row && JSON.parse(row.data);
      },
      { timeout: PUSH_SPACING_MS + 10_000 },
    )
    .toEqual(offline);

  // Coming back finds the same map, ready for the next wave.
  await page.reload();
  await expect(game.getByRole('button', { name: 'Bắt đầu đợt 2' })).toBeVisible();
  expect(await kept(page)).toEqual(offline);
});

test('a finger chooses a cell, builds and sells, and lets go of the cell with a second tap', async ({
  page,
  backend,
}) => {
  await join(page, backend);
  await page.goto(url(ID));
  const game = frame(page);
  const board = game.locator('#board');
  await expect(board).toBeVisible();
  const box = await board.boundingBox();
  if (!box) throw new Error('the map has no box');
  // The map fills its canvas from the middle; below the middle road lies grass.
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  const cannon = game.getByRole('button', { name: /^Pháo/ });
  await expect(cannon).toBeEnabled();
  await cannon.click();
  await expect.poll(() => towers(page)).toEqual(['cannon 0']);
  await expect(game.getByRole('button', { name: /^Nâng cấp/ }), 'not enough gold').toBeDisabled();
  await game.getByRole('button', { name: /^Bán/ }).click();
  await expect.poll(() => towers(page)).toEqual([]);
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  await expect(cannon).toBeVisible();
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  await expect(game.getByRole('button', { name: 'Bắt đầu đợt 1' })).toBeVisible();
});

test('a game from before the rules changed is gone, with a line that says so, and the speed stays', async ({
  page,
  backend,
}) => {
  const profile = await join(page, backend);
  // The save as it was before levels were files.
  const tower = { q: 2, r: 0, kind: 'arrow', level: 0, player: 0, spent: 50, cooldown: 0 };
  const state = { map: 'first', step: 900, phase: 'ready', lives: 18, gold: [90], wave: 1, waveStep: 0, nextId: 11 };
  const game = { ...state, towers: [tower], foes: [], shots: [] };
  await seedSave(backend, profile.id, ID, { version: 1, speed: 2, game });
  await page.goto(url(ID));
  const hub = frame(page);
  await expect(hub.getByText('Luật chơi vừa đổi nên ván cũ không chơi tiếp được. Đây là ván mới.')).toBeVisible();
  await expect(hub.getByRole('button', { name: 'Tốc độ 2×' })).toBeVisible();
  await hub.getByRole('button', { name: 'Bắt đầu đợt 1' }).click();
  await expect(hub.getByText('Đợt 1 đang tới.')).toBeVisible();
  await expect(hub.getByText('Luật chơi vừa đổi')).toHaveCount(0);
});

test.describe('the settings', () => {
  test.use({ hasTouch: true });

  interface WithSettings {
    readonly settings: { readonly all: Record<string, string>; readonly maps: Record<string, Record<string, string>> };
  }
  const settings = async (page: Page) => ((await kept(page)) as (Kept & WithSettings) | undefined)?.settings;

  for (const { width, height, by } of [
    { width: 360, height: 780, by: 'touch' },
    { width: 780, height: 360, by: 'keys' },
    { width: 1280, height: 800, by: 'mouse' },
  ] as const) {
    test(`are set by ${by} at ${width} × ${height}, for every map or only this one, and stay`, async ({
      page,
      backend,
    }) => {
      await page.setViewportSize({ width, height });
      await join(page, backend);
      await page.goto(url(ID));
      const game = frame(page);
      const opener = game.getByRole('button', { name: 'Cài đặt' });
      const drawer = game.getByRole('dialog', { name: 'Cài đặt' });
      const option = (group: RegExp, name: string) =>
        drawer.getByRole('group', { name: group }).getByRole('radio', { name });
      const press = async (target: Locator) => {
        if (by === 'touch') await target.tap();
        else if (by === 'mouse') await target.click();
        else {
          await target.focus();
          // A radio button is chosen by a space, any other by Enter.
          await target.press((await target.getAttribute('type')) === 'radio' ? 'Space' : 'Enter');
        }
      };
      await press(opener);
      await expect(drawer).toBeVisible();

      // Nothing is cut off at the sides, and what is below can be reached.
      const { inside, wide } = await drawer.evaluate((it) => {
        const { left, right, top, bottom } = it.getBoundingClientRect();
        const { innerWidth, innerHeight } = window;
        const within = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
        return { inside: within, wide: it.scrollWidth - it.clientWidth };
      });
      expect(inside, 'the drawer is on the screen').toBe(true);
      expect(wide, 'nothing sticks out').toBeLessThanOrEqual(0);

      await press(option(/^Đang đọc/, 'Không'));
      await expect.poll(async () => (await settings(page))?.all).toEqual({ reading: 'same' });
      await press(option(/^Thay đổi/, 'Chỉ map này'));
      await press(option(/^Hình/, 'Nhẹ'));
      await expect.poll(async () => Object.values((await settings(page))?.maps.first ?? {})).toEqual(['simple']);
      await expect(drawer.getByRole('group', { name: 'Hình Chỉ map này' })).toBeVisible();
      // The button that closes is free, also when the drawer is scrolled to its end.
      await drawer.getByRole('button', { name: 'Về như cũ' }).scrollIntoViewIfNeeded();
      await press(drawer.getByRole('button', { name: 'Đóng' }));
      await expect(drawer).toBeHidden();
      await expect(opener).toBeFocused();

      await page.reload();
      await press(opener);
      await expect(option(/^Đang đọc/, 'Không')).toBeChecked();
      await expect(option(/^Hình/, 'Nhẹ')).toBeChecked();
      await press(drawer.getByRole('button', { name: 'Về như cũ' }));
      await expect(option(/^Đang đọc/, 'Có')).toBeChecked();
      await expect(option(/^Hình/, 'Đẹp')).toBeChecked();
      await expect.poll(() => settings(page)).toEqual({ all: {}, maps: {} });
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
    });
  }

  test('time slows while a cell is chosen during a wave, says so, and does not once it is switched off', async ({
    page,
    backend,
  }) => {
    await join(page, backend);
    await page.goto(url(ID));
    const game = frame(page);
    const board = game.locator('#board');
    const note = game.getByText('Đang xem nên giặc đi chậm lại');
    await expect(board).toBeVisible();
    await board.press('ArrowRight');
    await expect(note).toBeHidden();
    await board.press('Escape');
    await game.getByRole('button', { name: 'Bắt đầu đợt 1' }).click();
    await board.press('ArrowRight');
    await expect(note).toBeVisible();
    // The game is kept every three seconds of a wave: sixty steps, or twelve while one reads.
    await expect.poll(async () => (await kept(page))?.game?.step ?? 0).toBeGreaterThan(0);
    expect((await kept(page))?.game?.step).toBeLessThan(45);
    await game.getByRole('button', { name: 'Cài đặt' }).click();
    await game
      .getByRole('group', { name: /^Đang đọc/ })
      .getByRole('radio', { name: 'Không' })
      .click();
    await expect(note).toBeHidden();
  });
});
