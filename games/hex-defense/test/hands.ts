// What the browser tests of looking around (looking.ts, wired.ts, travelling.ts) have in common: fingers and mice, and questions to the
// page of tools/try.ts.
import { pathToFileURL } from 'node:url';
import { expect as anyExpect, type Browser, chromium, type Page, webkit } from '@playwright/test';
import type { Hex } from '../rules/hex.ts';
import type { Trying } from '../tools/trying.ts';
import { levelOn } from './lands.ts';
import { complaintsOf } from './page.ts';
import { sketches } from './sketches.ts';

export type Spot = { readonly x: number; readonly y: number };
declare const trying: Trying;

/** Patient: three browsers draw at once without a graphics card, and on a busy machine a second becomes several. */
export const expect = anyExpect.configure({ timeout: 20_000 });
/** For what takes the enemies a walk over the land. */
export const A_WALK = { timeout: 90_000 };

/** How one touches the page. */
export interface Hand {
  tap(page: Page, at: Spot): Promise<void>;
  /** Goes from place to place without letting go; `during` is asked after each. */
  drag(page: Page, ways: readonly Spot[], during: (at: Spot) => Promise<void>): Promise<void>;
  /** Makes the land about a point larger, by at least a tenth. */
  enlarge(page: Page, at: Spot): Promise<void>;
}

/** Two presses with nothing between them, however slow the machine is: from outside they may come a second apart. */
export const pressTwice = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });

const mouse: Omit<Hand, 'tap'> = {
  async drag(page, [first, ...ways], during) {
    if (!first) return;
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (const at of ways) {
      await page.mouse.move(at.x, at.y);
      await during(at);
    }
    await page.mouse.up();
  },
  async enlarge(page, at) {
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -240);
  },
};
export const byMouse: Hand = { ...mouse, tap: (page, at) => page.mouse.click(at.x, at.y) };
export const byMouseAndTap: Hand = { ...mouse, tap: (page, at) => page.touchscreen.tap(at.x, at.y) };

/** Real touches, which only Chromium lets one send. */
export async function byTouch(page: Page): Promise<Hand> {
  const devtools = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: readonly Spot[]) =>
    devtools.send('Input.dispatchTouchEvent', { type, touchPoints: touchPoints.map((at, id) => ({ ...at, id })) });
  return {
    tap: (_, at) => page.touchscreen.tap(at.x, at.y),
    async drag(_, [first, ...ways], during) {
      if (!first) return;
      await send('touchStart', [first]);
      for (const at of ways) {
        await send('touchMove', [at]);
        await during(at);
      }
      await send('touchEnd', []);
    },
    async enlarge(_, { x, y }) {
      const pair = (half: number) => [
        { x: x - half, y: y - half / 2 },
        { x: x + half, y: y + half / 2 },
      ];
      await send('touchStart', pair(40));
      for (const half of [44, 48, 52, 56]) await send('touchMove', pair(half));
      await send('touchEnd', []);
    },
  };
}

export const mapOf = (name: string) => {
  const land = sketches().find((sketch) => sketch.name === `${name}.json`);
  if (!land) throw new Error(`no land ${name}`);
  return levelOn(land.map).map;
};
export const VALLEY = mapOf('thung-lung');
export const FIRST = mapOf('first');

export const view = (page: Page) =>
  page.evaluate(() => ({ ...trying.scene.view.view, moving: trying.scene.view.moving }));
export const where = (page: Page, hex: Hex) => page.evaluate((at) => trying.where(at), { q: hex.q, r: hex.r });
/** The cell is what a finger finds in its middle: neither a hill nor a button hides it. */
export const isInSight = (page: Page, hex: Hex) =>
  page.evaluate(
    (at) => {
      const { x, y } = trying.where(at);
      if (document.elementFromPoint(x, y)?.id !== 'board') return false;
      const found = trying.scene.pick(x, y, []);
      return found?.q === at.q && found.r === at.r;
    },
    { q: hex.q, r: hex.r },
  );
export const towers = (page: Page) =>
  page.evaluate(() => {
    const { game } = (trying.kept ?? { game: { towers: [] } }) as { game: { towers: Hex[] } };
    return game.towers.map(({ q, r }) => `${q},${r}`);
  });
export const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
export const rests = (page: Page) => expect.poll(async () => (await view(page)).moving).toBe(false);
export const named = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** What the HUD leaves of the picture, on the page: a view is in the middle of it. */
export const freeOf = (page: Page) =>
  page.evaluate(() => {
    const { width, height, room } = trying.scene.view;
    const { left = 0, top = 0 } = document.querySelector('#board')?.getBoundingClientRect() ?? {};
    return {
      x: left + room.left,
      y: top + room.top,
      width: width - room.left - room.right,
      height: height - room.top - room.bottom,
    };
  });
export const middleOf = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => ({
  x: x + width / 2,
  y: y + height / 2,
});
/** The button that starts a wave. */
export const horn = (wave: number) => `Thổi tù và, bắt đầu đợt ${wave}`;
export const CALL = 'Chạm một ô cỏ để xây tháp.';

export async function open(
  browser: Browser,
  file: string,
  land: string,
  options: Parameters<Browser['newContext']>[0],
) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const complaints = complaintsOf(page);
  await page.goto(`${pathToFileURL(file)}#land=${land}`);
  await page.waitForFunction(() => 'trying' in window);
  return { page, complaints, context };
}

/** The colour of the page at some points. */
export async function colours(page: Page, points: readonly Spot[]): Promise<(readonly [number, number, number])[]> {
  const picture = (await page.screenshot()).toString('base64');
  return page.evaluate(
    async ({ picture, points }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const pen = canvas.getContext('2d');
      if (!pen) throw new Error('no canvas');
      pen.drawImage(image, 0, 0);
      const dots = image.width / innerWidth;
      return points.map(({ x, y }) => {
        const [red = 0, green = 0, blue = 0] = pen.getImageData(Math.round(x * dots), Math.round(y * dots), 1, 1).data;
        return [red, green, blue] as const;
      });
    },
    { picture, points },
  );
}

const PHONE = { viewport: { width: 360, height: 700 }, hasTouch: true, isMobile: true };
const COMPUTER = { viewport: { width: 1000, height: 700 }, hasTouch: false };
/** Every browser the walks are taken in, and with what hand. */
export const ENGINES = [
  { name: 'Chromium by touch', engine: chromium, options: PHONE, hand: byTouch },
  { name: 'Chromium by mouse', engine: chromium, options: COMPUTER, hand: async () => byMouse },
  {
    name: 'WebKit by mouse and tap',
    engine: webkit,
    options: { ...PHONE, isMobile: false },
    hand: async () => byMouseAndTap,
  },
] as const;
