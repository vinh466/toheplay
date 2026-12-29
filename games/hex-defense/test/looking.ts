// Moves over a large land in a real browser as a player does: by touch and by mouse in Chromium, by mouse and tap in
// WebKit, and by keys in all: node test/looking.ts. Everything is done to the page of tools/try.ts, which is the real
// game without the hub, for the hub has no large land yet. How the view itself behaves is in camera.test.ts.
// `pnpm conformance` runs this, on every pull request.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Browser, chromium, expect, type Page, webkit } from '@playwright/test';
import { toWorld } from '../client/scene/place.ts';
import { walk } from '../client/ui/board.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import { tryPage } from '../tools/try.ts';
import type { Trying } from '../tools/trying.ts';
import { spots } from './bot.ts';
import { levelOn } from './lands.ts';
import { complaintsOf } from './page.ts';
import { sketches } from './sketches.ts';

type Spot = { readonly x: number; readonly y: number };
declare const trying: Trying;

/** How one touches the page. */
interface Hand {
  tap(page: Page, at: Spot): Promise<void>;
  /** Goes from place to place without letting go; `during` is asked after each. */
  drag(page: Page, ways: readonly Spot[], during: (at: Spot) => Promise<void>): Promise<void>;
  /** Makes the land about a point larger, by at least a tenth. */
  enlarge(page: Page, at: Spot): Promise<void>;
}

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
const byMouse: Hand = { ...mouse, tap: (page, at) => page.mouse.click(at.x, at.y) };
const byMouseAndTap: Hand = { ...mouse, tap: (page, at) => page.touchscreen.tap(at.x, at.y) };

/** Real touches, which only Chromium lets one send. */
async function byTouch(page: Page): Promise<Hand> {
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

const mapOf = (name: string) => {
  const land = sketches().find((sketch) => sketch.name === `${name}.json`);
  if (!land) throw new Error(`no land ${name}`);
  return levelOn(land.map).map;
};
const VALLEY = mapOf('thung-lung');
const FIRST = mapOf('first');

const view = (page: Page) => page.evaluate(() => ({ ...trying.scene.view.view, moving: trying.scene.view.moving }));
const where = (page: Page, hex: Hex) => page.evaluate((at) => trying.where(at), { q: hex.q, r: hex.r });
/** The cell is what a finger finds in its middle. */
const isInSight = (page: Page, hex: Hex) =>
  page.evaluate(
    (at) => {
      const { x, y } = trying.where(at);
      const found = trying.scene.pick(x, y, []);
      return found?.q === at.q && found.r === at.r;
    },
    { q: hex.q, r: hex.r },
  );
const towers = (page: Page) =>
  page.evaluate(() => {
    const { game } = (trying.kept ?? { game: { towers: [] } }) as { game: { towers: Hex[] } };
    return game.towers.map(({ q, r }) => `${q},${r}`);
  });
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const rests = (page: Page) => expect.poll(async () => (await view(page)).moving).toBe(false);
const named = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const CALL = 'Chạm một ô cỏ để xây tháp.';

async function open(browser: Browser, file: string, land: string, options: Parameters<Browser['newContext']>[0]) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const complaints = complaintsOf(page);
  await page.goto(`${pathToFileURL(file)}#land=${land}`);
  await page.waitForFunction(() => 'trying' in window);
  return { page, complaints, context };
}

/** All of the valley, from the first look to a tower on its far side. */
async function acrossTheValley(page: Page, hand: Hand): Promise<void> {
  const box = await page.locator('#board').boundingBox();
  if (!box) throw new Error('no map');
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const isOn = ({ x, y }: Spot) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

  // It opens on the keep, whose cells are wide enough for a finger; then nothing moves, and nothing is drawn.
  await expect.poll(async () => (await view(page)).cell).toBe(54);
  expect(isOn(await where(page, VALLEY.keep)), 'the keep is on the screen').toBe(true);
  await rests(page);
  const drawn = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const { scene } = trying;
    const { draw } = scene;
    let count = 0;
    scene.draw = (...all) => {
      count += 1;
      draw(...all);
    };
    await new Promise((resolve) => setTimeout(resolve, 400));
    scene.draw = draw;
    return count;
  });
  expect(drawn, 'pictures while nothing moves').toBe(0);

  // One finger drags: the ground stays under it, and nothing is chosen.
  const near = spots(VALLEY)
    .filter(({ q, r }) => Math.abs(r - VALLEY.keep.r) < 4 && Math.abs(q - VALLEY.keep.q) < 4)
    .at(0);
  if (!near) throw new Error('no cell by the keep');
  const held = await where(page, near);
  const went = await view(page);
  await hand.drag(
    page,
    [held, ...[10, 40, 90, 140].map((by) => ({ x: held.x + by / 4, y: held.y + by }))],
    async (at) => {
      if (at.y - held.y <= 10) return;
      const off = { x: held.x + 2.5, y: held.y + 10 };
      const goal = { x: at.x - off.x + held.x, y: at.y - off.y + held.y };
      // A browser may keep a move for its next picture.
      await expect.poll(async () => apart(await where(page, near), goal), 'the ground slips').toBeLessThan(1);
    },
  );
  await rests(page);
  expect((await view(page)).z, 'it went up the land').toBeLessThan(went.z - 1);
  await expect(page.getByText(CALL)).toBeVisible();

  // Two fingers or the wheel: nearer, about the point between them.
  const before = await view(page);
  const held2 = await where(page, near);
  await hand.enlarge(page, isOn(held2) ? held2 : middle);
  await expect.poll(async () => (await view(page)).cell).toBeGreaterThan(before.cell * 1.1);
  if (isOn(held2)) expect(apart(await where(page, near), held2), 'the ground slips').toBeLessThan(3);
  await expect(page.getByText(CALL)).toBeVisible();
  expect(await page.evaluate(() => window.visualViewport?.scale), 'the page itself').toBe(1);

  // The whole land, and from there a tap travels to the far side; only the next one chooses.
  await named(page, 'Cả bản đồ').click();
  await rests(page);
  expect(await page.evaluate(() => trying.scene.view.isWhole)).toBe(true);
  await expect(named(page, 'Ra xa'), 'it leads nowhere').toBeHidden();
  const isFar = await page.evaluate(() => trying.scene.view.isFar);
  // The farthest one that no hill hides.
  let far: Hex | undefined;
  for (const hex of spots(VALLEY).toSorted((a, b) => a.r - b.r)) {
    if (!(await isInSight(page, hex))) continue;
    far = hex;
    break;
  }
  if (!far) throw new Error('no far cell');
  if (isFar) {
    await hand.tap(page, await where(page, far));
    await rests(page);
    expect((await view(page)).cell).toBe(54);
    await expect(page.getByText(CALL), 'nothing is chosen').toBeVisible();
  }
  await hand.tap(page, await where(page, far));
  await named(page, /^Cung/).click();
  await expect.poll(() => towers(page)).toEqual([hexKey(far)]);
  await named(page, 'Đóng').click();

  // Home by its button, and back by the small map.
  if (!isFar) return;
  await named(page, 'Về thành').click();
  await rests(page);
  expect(isOn(await where(page, far))).toBe(false);
  const small = await page.locator('.small').boundingBox();
  if (!small) throw new Error('no small map');
  const part = (of: (hex: Hex) => number) => {
    const all = VALLEY.cells.map(of);
    return (of(far) - Math.min(...all)) / (Math.max(...all) - Math.min(...all));
  };
  await hand.tap(page, {
    x: small.x + small.width * (0.05 + 0.9 * part(({ q, r }) => q + r / 2)),
    y: small.y + small.height * (0.05 + 0.9 * part(({ r }) => r)),
  });
  await rests(page);
  expect(isOn(await where(page, far)), 'the far side by the small map').toBe(true);
}

/** By keys alone: to any cell, which is on the screen when it is chosen. */
async function byKeys(page: Page): Promise<void> {
  const board = page.locator('#board');
  const box = await board.boundingBox();
  if (!box) throw new Error('no map');
  await board.focus();
  await page.keyboard.press('0');
  await expect.poll(() => page.evaluate(() => trying.scene.view.isWhole)).toBe(true);
  await page.keyboard.press('h');
  await expect.poll(() => page.evaluate(() => trying.scene.view.isWhole)).toBe(false);
  await rests(page);
  const { cell, x } = await view(page);
  await page.keyboard.press('+');
  await rests(page);
  expect((await view(page)).cell).toBeGreaterThan(cell);
  await page.keyboard.press('-');
  await rests(page);
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await view(page)).x).toBeGreaterThan(x + 0.5);
  await page.keyboard.up('KeyD');
  await rests(page);

  let at = VALLEY.gates[0] as Hex;
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowLeft']) {
    const next = walk(VALLEY, at, key);
    if (!next) continue;
    at = next;
    await page.keyboard.press(key);
    await rests(page);
    const spot = await where(page, at);
    const isWell = spot.x > box.x + 20 && spot.x < box.x + box.width - 20 && spot.y > box.y + 20;
    expect(isWell && spot.y < box.y + box.height - 60, `${hexKey(at)} is well on the screen`).toBe(true);
  }
  await named(page, /^Cung/).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await towers(page)).includes(hexKey(at))).toBe(true);
}

/** The colour of the page at some points. */
async function colours(page: Page, points: readonly Spot[]): Promise<(readonly [number, number, number])[]> {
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

/** What the ground shows for a chosen cell, which only a graphics card draws; and the arrow. */
async function onTheFirstLevel(page: Page, hand: Hand): Promise<void> {
  const road = FIRST.roads[0]?.cells ?? [];
  const free = spots(FIRST);
  const far = (a: Hex, b: Hex) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  // A cell beside the road, the road next to it, and the road beyond any reach, where it runs straight and so through the
  // middle of its cell.
  const chosen = free.find((hex) => road.some((one) => far(one, hex) === 1)) as Hex;
  const inside = road.find((one) => far(one, chosen) === 1);
  const outside = road.find((one, i) => {
    const [before, after] = [road[i - 1], road[i + 1]];
    const isStraight = before && after && before.q + after.q === 2 * one.q && before.r + after.r === 2 * one.r;
    return isStraight && far(one, chosen) > 3;
  });
  if (!inside || !outside) throw new Error('no such road');
  // All of it is in sight, so two buttons lead nowhere: they are gone, and the land there can be touched.
  const gone = page.getByLabel('Cả bản đồ', { exact: true });
  await expect(gone).toBeHidden();
  const place = await page.locator('.looks').boundingBox();
  if (!place) throw new Error('no buttons');
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [
    place.x + 20,
    place.y + place.height / 2,
  ] as const);
  expect(under, 'where a button was').toBe('board');
  const points = [await where(page, inside), await where(page, outside), await where(page, chosen)];
  const plain = await colours(page, points);
  await hand.tap(page, points[2] as Spot);
  await expect(named(page, 'Đóng')).toBeVisible();
  await page.waitForTimeout(150);
  const lit = await colours(page, points);
  const [red, , blue] = [0, 1, 2].map((i) => (lit[0]?.[i] ?? 0) - (plain[0]?.[i] ?? 0)) as [number, number, number];
  expect(red, 'the road in reach is lit').toBeGreaterThan(8);
  expect(red, 'and warmer').toBeGreaterThan(blue + 8);
  expect(lit[1], 'the road beyond is as it was').toEqual(plain[1]);
  expect(lit[2], 'the chosen block is lit').not.toEqual(plain[2]);
  await named(page, 'Đóng').click();
  await page.waitForTimeout(150);
  expect(await colours(page, points), 'all is as it was').toEqual(plain);

  // Enemies by the keep, out of sight: an arrow, which leads there and is gone then.
  await named(page, 'Lại gần').click();
  await named(page, 'Lại gần').click();
  const { x, y } = (await page.locator('#board').boundingBox()) ?? { x: 0, y: 0 };
  await hand.drag(
    page,
    [120, 200, 300].map((by) => ({ x: x + 30 + by, y: y + by })),
    async () => {},
  );
  await hand.drag(
    page,
    [120, 200, 300].map((by) => ({ x: x + 30 + by, y: y + by })),
    async () => {},
  );
  const arrow = named(page, 'Giặc sát thành');
  await expect(arrow).toBeHidden();
  for (const name of [/^Bắt đầu đợt 1/, /^Tốc độ/, /^Tốc độ/]) await named(page, name).click();
  await expect(arrow).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[aria-live]').getByText('Giặc sát thành'), 'a screen reader hears it').toHaveCount(1);
  // Wherever the keep lies, the arrow covers neither the buttons nor the small map.
  for (const [right, down] of [
    [6, 9],
    [2.5, 11],
    [0, 12],
    [-2.5, 11],
    [-6, 9],
  ] as const) {
    const keep = toWorld(FIRST.keep.q, FIRST.keep.r);
    await page.evaluate((to) => trying.scene.view.set(to), { x: keep.x - right, z: keep.z - down, cell: 130 });
    await page.waitForTimeout(150);
    const [sign, ...others] = await Promise.all(
      [arrow, page.locator('.looks'), page.locator('.small')].map((one) => one.boundingBox()),
    );
    if (!sign || others.length < 2) throw new Error(`no arrow, ${right} ${down}`);
    for (const other of others) {
      if (!other) throw new Error('no buttons or no small map');
      const isApart =
        sign.x + sign.width <= other.x ||
        other.x + other.width <= sign.x ||
        sign.y + sign.height <= other.y ||
        other.y + other.height <= sign.y;
      expect(isApart, `it covers nothing, ${right} ${down}`).toBe(true);
    }
  }
  const button = await arrow.boundingBox();
  if (!button) throw new Error('no arrow');
  await hand.tap(page, { x: button.x + button.width / 2, y: button.y + button.height / 2 });
  await rests(page);
  await expect(arrow).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.id), 'the keys are on the map').toBe('board');
}

const PHONE = { viewport: { width: 360, height: 700 }, hasTouch: true, isMobile: true };
const COMPUTER = { viewport: { width: 1000, height: 700 } };
const RUNS = [
  { name: 'Chromium by touch', engine: chromium, options: PHONE, hand: byTouch },
  { name: 'Chromium by mouse', engine: chromium, options: COMPUTER, hand: async () => byMouse },
  {
    name: 'WebKit by mouse and tap',
    engine: webkit,
    options: { ...PHONE, isMobile: false },
    hand: async () => byMouseAndTap,
  },
] as const;

/** `node test/looking.ts "Chromium by touch"` does that one only. */
const only = process.argv[2] ?? '';
const folder = mkdtempSync(join(tmpdir(), 'thu-thanh-'));
const file = join(folder, 'try.html');
writeFileSync(file, await tryPage());
try {
  await Promise.all(
    RUNS.filter(({ name }) => name.includes(only)).map(async ({ name, engine, options, hand }) => {
      const browser = await engine.launch();
      const runs = [
        ['thung-lung', 'across the valley', {}, async (page: Page) => acrossTheValley(page, await hand(page))],
        ['thung-lung', 'by keys', {}, byKeys],
        // Without motion, so that two pictures of the same are the same.
        [
          'first',
          'on the first level',
          { reducedMotion: 'reduce' },
          async (page: Page) => onTheFirstLevel(page, await hand(page)),
        ],
      ] as const;
      for (const [land, what, more, run] of runs) {
        const { page, complaints, context } = await open(browser, file, land, { ...options, ...more });
        try {
          await run(page);
          expect(complaints, 'the page complains').toEqual([]);
          console.log(`${name}, ${what}: as it should`);
        } catch (error) {
          console.error(`${name}, ${what}: ${error instanceof Error ? error.stack : error}`);
          process.exitCode = 1;
        }
        await context.close();
      }
      await browser.close();
    }),
  );
} finally {
  rmSync(folder, { recursive: true });
}
