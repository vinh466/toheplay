// Acts on a cell in a real browser, run by looking.ts: a tower is built, raised, read about and sold by finger, by mouse
// and by keys alone. What can be done is in acts.test.ts, where it stands in near.test.ts; here it is tied to the page.
import type { Page } from '@playwright/test';
import { levelById } from '../content/levels.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import READY_TO_FORM from '../scenes/truoc-dang-cuoi.json' with { type: 'json' };
import type { Trying } from '../tools/trying.ts';
import { spots } from './bot.ts';
import {
  colours,
  expect,
  FIRST,
  type Hand,
  isInSight,
  middleOf,
  named,
  pressTwice,
  rests,
  towers,
  VALLEY,
  where,
} from './hands.ts';

declare const trying: Trying;

interface Kept {
  readonly game: {
    readonly gold: readonly number[];
    readonly towers: readonly { kind: string; level: number; form?: string; aim?: string }[];
  };
}
/** What the rules say there is; nothing is kept before the first order. */
const built = (page: Page) =>
  page.evaluate(() => {
    const { game } = (trying.kept ?? { game: undefined }) as unknown as Partial<Kept>;
    return game ? `${game.gold[0]}: ${game.towers.map(({ kind, level }) => `${kind} ${level}`).join(', ')}` : 'nothing';
  });
const FIRST_CELL = spots(FIRST)[0] as Hex;
const card = (page: Page) => page.locator('#card');
const act = (page: Page, id: string) => page.locator(`#act-${id}`);
const boxOf = async (page: Page, id: string) => {
  const box = await act(page, id).boundingBox({ timeout: 5000 });
  if (!box) throw new Error(`no ${id}`);
  return box;
};

/** With a finger the first touch shows and the second does it. */
export async function byFinger(page: Page): Promise<void> {
  const tap = async (id: string) => {
    const { x, y } = middleOf(await boxOf(page, id));
    await page.touchscreen.tap(x, y);
  };
  const choose = async () => {
    const { x, y } = await where(page, FIRST_CELL);
    await page.touchscreen.tap(x, y);
    await rests(page);
  };
  await choose();
  await expect(named(page, /^Cung, 50 vàng/)).toBeVisible();
  await expect(card(page), 'nothing is told before it is asked').toBeHidden();
  const before = await boxOf(page, 'arrow');
  await tap('arrow');
  await expect(card(page)).toContainText('Chạm lần nữa để xây');
  expect(await built(page), 'looking changes nothing').toBe('nothing');
  expect(await boxOf(page, 'arrow'), 'the button stays where the thumb is').toEqual(before);
  // Another one is looked at, not built.
  await tap('frost');
  await expect(card(page)).toContainText('Băng');
  expect(await built(page)).toBe('nothing');
  await tap('arrow');
  await tap('arrow');
  await expect.poll(() => built(page)).toBe('100: arrow 0');
  await expect(act(page, 'arrow'), 'the next one is built elsewhere').toBeHidden();

  await choose();
  await tap('raise');
  await expect(card(page)).toContainText('Chạm lần nữa để nâng');
  expect(await built(page)).toBe('100: arrow 0');
  await tap('raise');
  await expect.poll(() => built(page)).toBe('40: arrow 1');
  // One goes on from there: what is too dear can be looked at, and is not done however often it is touched.
  await tap('raise');
  await tap('raise');
  await expect(card(page)).toContainText(/Còn thiếu \d+ vàng/);
  await tap('raise');
  expect(await built(page)).toBe('40: arrow 1');

  await tap('facts');
  await expect(page.locator('#facts')).toContainText('Cung, cấp 2');
  await expect(act(page, 'sell')).toBeHidden();
  await named(page, 'Đóng').click();
  await expect(page.locator('#facts')).toBeHidden();

  // Two touches at once are one that slipped.
  await pressTwice(page, 'act-sell');
  await expect(named(page, /^Bán thật\?/)).toBeVisible();
  await expect(page.locator('[aria-live]').getByText(/Bán thật\?/), 'it is heard too').toHaveCount(1);
  expect(await built(page)).toBe('40: arrow 1');
  await page.waitForTimeout(600);
  await tap('sell');
  await expect.poll(() => towers(page)).toEqual([]);
}

/**
 * What else a tower offers comes a little after the first picture, perhaps while it is chosen: a last form takes a row of
 * its own then, and all that stands there still has its place.
 */
export async function beforeTheRest(page: Page): Promise<void> {
  const { game } = READY_TO_FORM;
  const highest = game.towers.find(({ level }) => level === 2);
  const cells = spots((levelById(game.level) as Level).map);
  const upper = cells.toSorted((a, b) => a.r - b.r).slice(0, cells.length / 2);
  const save = { ...READY_TO_FORM, game: { ...game, towers: upper.map(({ q, r }) => ({ ...highest, q, r })) } };
  // The page asks for it by a timer. Without that the first touch on the land does, and it comes right after.
  await page.addInitScript(
    ({ after, save }) => {
      const real = window.setTimeout;
      window.setTimeout = ((run: () => void, ms = 0, ...more: unknown[]) =>
        real(run, ms === after ? 1e8 : ms, ...more)) as typeof window.setTimeout;
      localStorage.setItem('thu-thanh/try', save);
    },
    { after: 600, save: JSON.stringify(save) },
  );
  await page.reload();
  await page.waitForFunction(() => 'trying' in window);
  await page.locator('#go').click();
  await rests(page);
  const seen: Hex[] = [];
  for (const cell of upper) if (await isInSight(page, cell)) seen.push(cell);
  const [cell] = seen;
  if (!cell) throw new Error('no tower in sight');
  const at = await where(page, cell);
  await page.touchscreen.tap(at.x, at.y);
  await rests(page);
  await page.waitForTimeout(200);
  for (const id of ['form', 'sell', 'aim', 'facts']) await expect(act(page, id), id).toBeInViewport({ ratio: 0.9 });
  await expect(card(page)).toBeInViewport({ ratio: 0.9 });
}

/** A last form: a tile only shows it, at work on the road between two waves, and the amber button takes it. */
export async function takesAForm(page: Page): Promise<void> {
  const tap = async (name: string | RegExp) => {
    const box = await named(page, name).boundingBox({ timeout: 5000 });
    if (!box) throw new Error(`no ${name}`);
    const { x, y } = middleOf(box);
    await page.touchscreen.tap(x, y);
  };
  const choose = async () => {
    const { x, y } = await where(page, FIRST_CELL);
    await page.touchscreen.tap(x, y);
    await rests(page);
  };
  /** Of the tower there. */
  const kept = () =>
    page.evaluate(() => {
      const [tower] = (trying.kept as unknown as Kept | null)?.game.towers ?? [];
      return `${tower?.form ?? 'plain'} ${tower?.aim ?? 'by itself'}`;
    });
  await choose();
  for (let i = 0; i < 2; i++) await tap(/^Cung, 50 vàng/);
  await choose();
  for (let i = 0; i < 4; i++) await tap(/^Nâng/);
  await expect(act(page, 'raise')).toBeHidden();
  // It has come where the finger still is: so soon after the last touch it would be one that slipped.
  await page.waitForTimeout(600);
  await tap('Dạng cuối');
  await tap(/^Mắt Cú, 200 vàng/);
  await expect(page.locator('#facts')).toContainText('Bắn rất xa');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => trying.scene.busy), 'it is seen at work').toBe(true);
  expect(await kept(), 'looking changes nothing').toBe('plain by itself');
  await tap(/^Chọn Mắt Cú/);
  await expect.poll(kept).toBe('owl by itself');
  await expect.poll(() => page.evaluate(() => trying.scene.busy), 'then all is still').toBe(false);
  await choose();
  await expect(act(page, 'form'), 'a tower takes one').toBeHidden();
  await tap('Ngắm');
  await tap(/^Cuối hàng/);
  await expect.poll(kept).toBe('owl last');
  await named(page, 'Đóng').click();
  await expect(act(page, 'aim')).toBeVisible();
}

/** A mouse shows by pointing, so one press does it; but for selling. */
export async function byPointing(page: Page, hand: Hand): Promise<void> {
  const point = async (id: string) => {
    const { x, y } = middleOf(await boxOf(page, id));
    await page.mouse.move(x, y);
  };
  const choose = async () => {
    await hand.tap(page, await where(page, FIRST_CELL));
    await rests(page);
  };
  await choose();
  await point('cannon');
  await expect(card(page)).toContainText('Pháo');
  await point('arrow');
  await expect(card(page)).toContainText('Cung');
  await page.mouse.move(5, 300);
  await expect(card(page)).toBeHidden();
  expect(await built(page)).toBe('nothing');
  // Who is fast is not held up: the cell and then its button, with nothing between them.
  const button = middleOf(await boxOf(page, 'arrow'));
  await page.evaluate(() => trying.back());
  await rests(page);
  const at = await where(page, FIRST_CELL);
  await page.mouse.click(at.x, at.y);
  await page.mouse.click(button.x, button.y);
  await expect.poll(() => built(page)).toBe('100: arrow 0');
  await choose();
  await point('sell');
  await page.mouse.down();
  await page.mouse.up();
  await expect(named(page, /^Bán thật\?/)).toBeVisible();
  expect(await built(page)).toBe('100: arrow 0');
  await page.waitForTimeout(600);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => towers(page)).toEqual([]);
}

/** Nothing but keys: the numbers are the buttons in their order, and Escape goes back one step at a time. */
export async function byNumbers(page: Page): Promise<void> {
  const { keyboard } = page;
  const board = page.locator('#board');
  await board.focus();
  await keyboard.press('ArrowRight');
  await expect(act(page, 'arrow')).toBeVisible();
  await keyboard.press('1');
  await expect(card(page)).toContainText('Chạm lần nữa để xây');
  await expect(page.locator('[aria-live]').getByText(/Cung/), 'a screen reader hears what it is worth').toHaveCount(1);
  await keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expect(act(page, 'arrow'), 'the cell is still chosen').toBeVisible();
  await keyboard.press('Escape');
  await expect(act(page, 'arrow')).toBeHidden();
  await keyboard.press('ArrowRight');
  await keyboard.press('ArrowLeft');
  for (let i = 0; i < 2; i++) await keyboard.press('1');
  await expect.poll(() => built(page)).toBe('100: arrow 0');

  // By the buttons themselves, as Tab reaches them.
  await board.focus();
  await keyboard.press('ArrowRight');
  await keyboard.press('ArrowLeft');
  await act(page, 'raise').focus();
  await keyboard.press('Enter');
  await expect(card(page)).toContainText('Chạm lần nữa để nâng');
  await keyboard.press('Enter');
  await expect.poll(() => built(page)).toBe('40: arrow 1');
  await act(page, 'facts').focus();
  await keyboard.press('Enter');
  await expect(named(page, 'Đóng')).toBeFocused();
  await keyboard.press('Escape');
  await expect(act(page, 'facts')).toBeFocused();
}

/** Two clicks at once choose a cell and order nothing, wherever the buttons came to stand. */
export async function byDoubleClick(page: Page): Promise<void> {
  const free = FIRST.cells.filter(({ ground }) => ground === 'grass');
  await page.evaluate(() => {
    const presses: number[] = [];
    Object.assign(globalThis, { presses });
    addEventListener('pointerdown', () => presses.push(performance.now()), true);
  });
  let quick = 0;
  for (const hex of free) {
    const { x, y } = await where(page, hex);
    await page.mouse.dblclick(x, y);
    await page.waitForTimeout(30);
    const apart = await page.evaluate(() => {
      const [first = 0, second = 0] = (globalThis as unknown as { presses: number[] }).presses.splice(0);
      return second - first;
    });
    // On a machine that is busy the second may come so late that it is a click of its own.
    if (apart < 300) {
      quick++;
      expect(await built(page), `${hex.q},${hex.r}`).toBe('nothing');
    } else if ((await built(page)) !== 'nothing') break;
    await page.mouse.move(2, 2);
    await page.evaluate(() => {
      while (document.querySelector('[id^=act-]')) trying.back();
    });
    await rests(page);
  }
  expect(quick, 'double clicks that were quick enough').toBeGreaterThan(5);
}

/**
 * The buttons stand at their block after everything that makes the view anew: a pause and a setting. And what
 * has gone with the land is not pressed by a key.
 */
export async function staysAtItsBlock(page: Page): Promise<void> {
  const free = FIRST.cells.filter(({ ground }) => ground === 'grass');
  const edge = [free[0], free.at(-1), free[4]] as Hex[];
  const tap = async (id: string) => {
    const box = await page.locator(`#${id}`).boundingBox();
    if (!box) throw new Error(`no ${id}`);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  const choose = async (hex: Hex) => {
    const { x, y } = await where(page, hex);
    await page.touchscreen.tap(x, y);
    await rests(page);
    await expect(act(page, 'arrow')).toBeVisible();
  };
  /** Where the buttons are, from the block they belong to. */
  const stand = async (hex: Hex) => {
    await rests(page);
    await page.waitForTimeout(150);
    const [box, at] = [await boxOf(page, 'cannon'), await where(page, hex)];
    return { x: Math.round((box.x - at.x) / 3), y: Math.round((box.y - at.y) / 3) };
  };
  for (const hex of edge) {
    await choose(hex);
    const before = await stand(hex);
    await tap('pause');
    await tap('settings');
    await tap('set-palette');
    await tap('back');
    await tap('on');
    expect(await stand(hex), `${hex.q},${hex.r}: after a setting`).toEqual(before);
    await page.evaluate(() => trying.back());
    await rests(page);
  }
  await choose(edge[0] as Hex);
  await named(page, 'Lại gần').click();
  await rests(page);
  await page.evaluate(() => trying.scene.view.set({ x: 30, z: 30, cell: 120 }));
  await expect(act(page, 'arrow')).toBeHidden();
  await page.keyboard.press('1');
  await expect(act(page, 'arrow'), 'the first key brings them back').toBeVisible();
  await expect(card(page)).toBeHidden();
  expect(await towers(page)).toEqual([]);
}

/** Better models bring another view, on a land that is larger than the glass; the buttons are where they were. */
export async function staysWhenModelsCome(page: Page): Promise<void> {
  await rests(page);
  // The upper cells, for which the land has to make room.
  const seen: { hex: Hex; y: number }[] = [];
  for (const hex of spots(VALLEY)) if (await isInSight(page, hex)) seen.push({ hex, y: (await where(page, hex)).y });
  const { hex } = seen.toSorted((a, b) => a.y - b.y)[0] ?? {};
  if (!hex) throw new Error('no cell in sight');
  const at = await where(page, hex);
  await page.touchscreen.tap(at.x, at.y);
  await rests(page);
  await page.waitForTimeout(150);
  const before = await boxOf(page, 'cannon');
  const plain = await page.evaluateHandle(() => trying.scene);
  await page.evaluate(() => trying.arrive());
  await expect.poll(() => plain.evaluate((scene) => scene !== trying.scene)).toBe(true);
  await rests(page);
  await page.waitForTimeout(150);
  const after = await boxOf(page, 'cannon');
  expect(Math.hypot(after.x - before.x, after.y - before.y), 'the button moved').toBeLessThan(3);
}

/** The pale tower stands on the block, and the card is there at once: also when everything takes six times as long. */
export async function atOnce(page: Page): Promise<void> {
  const devtools = await page.context().newCDPSession(page);
  const at = await where(page, FIRST_CELL);
  await page.touchscreen.tap(at.x, at.y);
  await rests(page);
  await page.waitForTimeout(400);
  const over = { x: at.x, y: at.y - 14 };
  const [plain] = await colours(page, [over]);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const took = await page.evaluate(() => {
    const started = performance.now();
    document.querySelector<HTMLElement>('#act-cannon')?.click();
    return { ms: performance.now() - started, isThere: document.querySelector('#card') !== null };
  });
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`the card of a cannon, six times slower: ${took.ms.toFixed(0)} ms`);
  expect(took.isThere).toBe(true);
  expect(took.ms, 'the card is ready').toBeLessThan(100);
  await page.waitForTimeout(400);
  expect((await colours(page, [over]))[0], 'a pale tower stands there').not.toEqual(plain);
}
