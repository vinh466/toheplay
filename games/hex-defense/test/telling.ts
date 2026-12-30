// What the towers did, asked for in a real browser (run by looking.ts): the meter opens its list, a row leads to its
// tower, the keys do the same, and what is turned off is gone. What the figures say is in figures.test.ts.
import type { Page } from '@playwright/test';
import { hexKey } from '../rules/hex.ts';
import type { Trying } from '../tools/trying.ts';
import { spots } from './bot.ts';
import { A_WALK, expect, FIRST, type Hand, middleOf, named, towers, where } from './hands.ts';

declare const trying: Trying;

export async function tellsWhatTowersDid(page: Page, hand: Hand): Promise<void> {
  const by = (id: string) => page.locator(`[id="${id}"]`);
  const press = async (id: string) => {
    const box = await by(id).boundingBox();
    if (!box) throw new Error(`no ${id}`);
    await hand.tap(page, middleOf(box));
  };
  const [first, second] = spots(FIRST);
  if (!first || !second) throw new Error('no cells');
  for (const cell of [first, second]) {
    await hand.tap(page, await where(page, cell));
    await named(page, /^Cung/).click();
    await expect.poll(() => towers(page)).toContain(hexKey(cell));
  }
  await expect(by('meter'), 'there is nothing to tell before the first wave').toHaveCount(0);
  await press('wave');
  await expect(by('meter')).toContainText(/đánh [1-9]/, A_WALK);

  await press('meter');
  const list = by('meter-sheet');
  await expect(list).toContainText('Trong đợt 1');
  await expect(page.locator('[id^="tower-"]')).toHaveCount(2);
  // At a chosen cell its card has the room of the list.
  await press(`tower-${hexKey(second)}`);
  await expect(by('card')).toContainText('Cung, cấp 1');
  await expect(list).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(by('card')).toHaveCount(0);

  // By keys; and once opened it stays so, whatever one looked at meanwhile.
  await expect(list).toHaveCount(1);
  await by('meter').focus();
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(1);
  await by(`tower-${hexKey(first)}`).focus();
  await page.keyboard.press('Enter');
  await expect(by('card')).toContainText('Cung, cấp 1');
  await page.keyboard.press('Escape');

  await press('pause');
  await press('settings');
  for (const [id, off] of [
    ['set-numbers', 'Số sát thương: Tắt'],
    ['set-meter', 'Bảng sức đánh: Tắt'],
  ] as const) {
    for (let i = 0; i < 3; i++) await press(id);
    await expect(named(page, off)).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await press('on');
  await expect(by('pause')).toBeVisible();
  await expect(by('meter')).toHaveCount(0);
  await expect(list).toHaveCount(0);
  const { settings } = (await page.evaluate(() => trying.kept)) as unknown as { settings: { all: object } };
  expect(Object.entries(settings.all).map(([id, value]) => [id.split('.')[0], value])).toEqual(
    expect.arrayContaining([
      ['numbers', 'off'],
      ['meter', 'off'],
    ]),
  );
}
