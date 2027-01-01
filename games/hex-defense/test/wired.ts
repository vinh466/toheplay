// What ties the view to the page and to the game, each tried in a real browser by looking.ts: a pause, the end of a game,
// models that come late, who has the keys, and what lies over the picture. How the view itself behaves is in
// camera.test.ts.
import type { Page } from '@playwright/test';
import type { Hex } from '../rules/hex.ts';
import type { Trying } from '../tools/trying.ts';
import { spots } from './bot.ts';
import {
  A_WALK,
  CALL,
  colours,
  expect,
  FIRST,
  type Hand,
  horn,
  named,
  rests,
  type Spot,
  view,
  where,
} from './hands.ts';

declare const trying: Trying;

async function boxOf(page: Page, part: string) {
  const box = await page.locator(part).boundingBox();
  if (!box) throw new Error(`no ${part}`);
  return box;
}
/** So near that not all of the first level is on the screen. */
async function nearer(page: Page): Promise<void> {
  for (let i = 0; i < 2; i++) await named(page, 'Lại gần').click();
  await rests(page);
}
/** Down the land from its upper part, where nothing lies over it. */
async function way(page: Page): Promise<readonly Spot[]> {
  const { x, y, width } = await boxOf(page, '#board');
  return [150, 180, 220, 270].map((by) => ({ x: x + width / 2 + by / 6, y: y + by }));
}
const holder = (page: Page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.ariaLabel);

/** A gesture that is cut short holds nothing any more, and never ends in a choice. */
export async function cutShort(page: Page, hand: Hand): Promise<void> {
  await nearer(page);
  const ways = await way(page);
  /** Does something in the middle of a drag; the rest of it must move nothing. */
  async function during(what: string, act: () => Promise<unknown>): Promise<void> {
    let count = 0;
    let held = await view(page);
    await hand.drag(page, ways, async () => {
      count += 1;
      if (count !== 2) return;
      const before = held;
      await expect.poll(async () => (await view(page)).z, 'it is dragged').not.toBe(before.z);
      // The second move may still be on its way.
      let last = await view(page);
      await expect
        .poll(async () => {
          await page.waitForTimeout(60);
          const now = await view(page);
          const isSame = now.x === last.x && now.z === last.z;
          last = now;
          return isSame;
        })
        .toBe(true);
      await act();
      await rests(page);
      held = await view(page);
    });
    await page.waitForTimeout(150);
    expect(await view(page), what).toEqual(held);
    await expect(page.getByText(CALL), `${what}: nothing is chosen`).toBeVisible();
  }
  await during('a pause', () => page.evaluate(() => trying.pause()));
  await page.evaluate(() => trying.resume());
  await during('going home', () => page.evaluate(() => trying.scene.view.goHome()));
  await nearer(page);
  // Plain shapes until now; what comes is another scene with another view, which stands where the old one did.
  const plain = await page.evaluateHandle(() => trying.scene);
  let there = await view(page);
  await during('late models', async () => {
    await expect.poll(async () => (await view(page)).moving).toBe(false);
    there = await view(page);
    await page.evaluate(() => trying.arrive());
    await expect.poll(() => plain.evaluate((scene) => scene !== trying.scene)).toBe(true);
  });
  expect(await view(page), 'the view is where it was').toEqual(there);
}

/** Models that come while the game is paused: the picture is at once the one that is there when it goes on. */
export async function lateInAPause(page: Page): Promise<void> {
  await nearer(page);
  // Two buttons that led nowhere come back with it.
  await page.waitForTimeout(300);
  const { x, y, width, height } = await boxOf(page, '#board');
  const points = [0.2, 0.35, 0.5, 0.65, 0.8].flatMap((across) =>
    [0.2, 0.35, 0.5, 0.65].map((down) => ({ x: x + width * across, y: y + height * down })),
  );
  await page.evaluate(() => trying.pause());
  const plain = await page.evaluateHandle(() => trying.scene);
  await page.evaluate(() => trying.arrive());
  await expect.poll(() => plain.evaluate((scene) => scene !== trying.scene)).toBe(true);
  await page.waitForTimeout(100);
  const paused = await colours(page, points);
  await page.evaluate(() => trying.resume());
  await page.waitForTimeout(200);
  expect(await colours(page, points)).toEqual(paused);
}

/** The keys of a mouse and of a board, and who has them. */
export async function keysAndWheel(page: Page): Promise<void> {
  await nearer(page);
  const board = page.locator('#board');
  const still = async (what: string) => {
    await rests(page);
    const before = await view(page);
    await page.waitForTimeout(120);
    expect(await view(page), what).toEqual(before);
  };
  const runs = async (what: string) => {
    // From the middle, for at the land's edge no key moves it.
    await page.evaluate(() => {
      const { view } = trying.scene;
      const { cell } = view.view;
      view.showWhole();
      view.set({ ...view.goal, cell });
    });
    const { x } = await view(page);
    await expect.poll(async () => Math.abs((await view(page)).x - x), what).toBeGreaterThan(0.2);
  };

  // A held key goes on until it is let go, the window is left, or the game is paused; after a pause it goes on. Which
  // button has the keys is all the same.
  await board.focus();
  await page.keyboard.down('KeyA');
  await runs('a held key');
  await page.evaluate(() => trying.pause());
  await still('a pause');
  await page.evaluate(() => trying.resume());
  await still('and after it, until the key is heard again');
  await page.keyboard.down('KeyA');
  await runs('a key still held after a pause');
  // Another scene with another view.
  const plain = await page.evaluateHandle(() => trying.scene);
  await page.evaluate(() => trying.arrive());
  await expect.poll(() => plain.evaluate((scene) => scene !== trying.scene)).toBe(true);
  await page.keyboard.down('KeyA');
  await runs('a key still held when the models come');
  await named(page, 'Lại gần').focus();
  await runs('a button has the keys');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await still('the window was left');
  await page.keyboard.up('KeyA');

  // Only the first button of a mouse drags.
  const [from, , , to] = await way(page);
  if (!from || !to) throw new Error('no way');
  const before = await view(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'middle' });
  // The first move only tells a drag from a tap.
  await page.mouse.move(from.x, from.y + 20);
  await page.mouse.move(to.x, to.y);
  // A browser may keep a move for its next picture.
  await page.waitForTimeout(100);
  await page.mouse.up({ button: 'middle' });
  expect(await view(page), 'by the wheel pressed down').toEqual(before);

  // Some browsers count the wheel in lines; and with Ctrl a wheel turns farther than two fingers ever do.
  const turn = async (how: { deltaY: number; deltaMode?: number; ctrlKey?: boolean }) => {
    const { cell } = await view(page);
    await board.evaluate(
      (it, { how, at }) => it.dispatchEvent(new WheelEvent('wheel', { clientX: at.x, clientY: at.y, ...how })),
      { how: { bubbles: true, cancelable: true, ...how }, at: from },
    );
    return (await view(page)).cell / cell;
  };
  expect(await turn({ deltaY: 3, deltaMode: 1 }), 'three lines').toBeCloseTo(Math.exp(-3 * 33 * 0.0015), 3);
  expect(await turn({ deltaY: 100 }), 'a notch').toBeCloseTo(Math.exp(-0.15), 3);
  expect(await turn({ deltaY: -5, ctrlKey: true }), 'two fingers').toBeCloseTo(Math.exp(0.05), 3);
  expect(await turn({ deltaY: 120, ctrlKey: true }), 'a notch with Ctrl').toBeCloseTo(Math.exp(-0.25), 3);

  // A button that goes away while it has the keys leaves them to the map; reached by keys, it stays.
  await named(page, 'Cả bản đồ').click();
  await rests(page);
  await expect.poll(() => holder(page), 'pressed with a mouse').toBe('board');
  await nearer(page);
  await named(page, 'Cả bản đồ').focus();
  await page.keyboard.press('Enter');
  await rests(page);
  await page.waitForTimeout(1300);
  expect(await holder(page), 'pressed with a key').toBe('whole');
}

/** What the picture is told about the chosen cell. */
export async function whatOneCanPay(page: Page, hand: Hand): Promise<void> {
  const told = () =>
    page.evaluate(async () => {
      const { scene } = trying;
      const { draw } = scene;
      let as: string | undefined;
      scene.draw = (...all) => {
        as = all[3]?.as;
        draw(...all);
      };
      const { width, height, room, unit } = scene.view;
      scene.resize(width, height, room, unit);
      await new Promise((resolve) => setTimeout(resolve, 200));
      scene.draw = draw;
      return as;
    });
  const free = spots(FIRST);
  const choose = async (hex: Hex | undefined) => {
    if (!hex) throw new Error('no cell');
    await hand.tap(page, await where(page, hex));
    await expect(named(page, /^Cung/)).toBeVisible();
  };
  // The first game's gold is three towers of the cheapest kind.
  for (const hex of [free[0], free[8], free[16]]) {
    await choose(hex);
    await named(page, /^Cung/).click();
    await expect(named(page, /^Cung/)).toBeHidden();
  }
  await choose(free[12]);
  await page.locator('#board').focus();
  expect(await told(), 'nothing can be paid').toBe('dear');
}

/** It ends under a finger that drags: the view goes home all the same, and the finger holds it no more. */
export async function lostWhileDragging(page: Page, hand: Hand): Promise<void> {
  await nearer(page);
  const { width, height } = await boxOf(page, '.small');
  /** Dots of the colour of enemies on the small map. */
  const foes = () =>
    page.locator('.small').evaluate((it) => {
      const small = it as HTMLCanvasElement;
      const { data } = small.getContext('2d')?.getImageData(0, 0, small.width, small.height) ?? { data: [] };
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 0xff && data[i + 1] === 0x4f && data[i + 2] === 0x3f) count += 1;
      }
      return count;
    });
  expect(width * height).toBeGreaterThan(0);
  expect(await foes(), 'nobody comes').toBe(0);
  for (const name of [horn(1), /^Tốc độ/, /^Tốc độ/]) await named(page, name).click();
  await expect.poll(foes, 'the small map shows who comes').toBeGreaterThan(3);
  let count = 0;
  await hand.drag(page, await way(page), async () => {
    count += 1;
    if (count !== 2) return;
    expect(await page.evaluate(() => trying.scene.view.isWhole)).toBe(false);
    await expect(page.locator('#ending')).toHaveText(/^Thành bị phá/, A_WALK);
    await rests(page);
  });
  await rests(page);
  expect(await page.evaluate(() => trying.scene.view.isWhole), 'home').toBe(true);
}
