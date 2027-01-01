// Moves over a large land in a real browser as a player does: by touch and by mouse in Chromium, by mouse and tap in
// WebKit, and by keys in all: node test/looking.ts. Everything is done to the page of tools/try.ts, which is the real
// game without the hub, for the hub has no large land yet. How the view itself behaves is in camera.test.ts; what ties it
// to the page is in wired.ts, and run from here.
// `pnpm conformance` runs this, on every pull request.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { toWorld } from '../client/scene/place.ts';
import { walk } from '../client/ui/board.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import { tryPage } from '../tools/try.ts';
import type { Trying } from '../tools/trying.ts';
import {
  atOnce,
  beforeTheRest,
  byDoubleClick,
  byFinger,
  byNumbers,
  byPointing,
  staysAtItsBlock,
  staysWhenModelsCome,
  takesAForm,
} from './acting.ts';
import { spots } from './bot.ts';
import {
  A_WALK,
  apart,
  CALL,
  colours,
  ENGINES,
  expect,
  FIRST,
  freeOf,
  type Hand,
  horn,
  isInSight,
  middleOf,
  named,
  open,
  rests,
  type Spot,
  towers,
  VALLEY,
  view,
  where,
} from './hands.ts';
import {
  answersInSound,
  isDrawnWhenItChanges,
  losesItsLayer,
  playsMusic,
  restsAndGoesOn,
  suitsSlowOnes,
  takesSettings,
} from './shown.ts';
import { tellsWhatTowersDid } from './telling.ts';
import { cutShort, keysAndWheel, lateInAPause, lostWhileDragging, whatOneCanPay } from './wired.ts';

declare const trying: Trying;

/** All of the valley, from the first look to a tower on its far side. */
async function acrossTheValley(page: Page, hand: Hand): Promise<void> {
  const box = await page.locator('#board').boundingBox();
  if (!box) throw new Error('no map');
  const middle = middleOf(await freeOf(page));
  const isOn = ({ x, y }: Spot) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

  // It opens on the keep, whose cells are wide enough for a finger; then nothing moves, and nothing is drawn.
  await expect.poll(async () => (await view(page)).cell).toBe(54);
  expect(isOn(await where(page, VALLEY.keep)), 'the keep is on the screen').toBe(true);
  await rests(page);
  const drawn = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const { scene } = trying;
    const { draw } = scene;
    let count = -trying.hudDrawn;
    scene.draw = (...all) => {
      count += 1;
      draw(...all);
    };
    await new Promise((resolve) => setTimeout(resolve, 400));
    scene.draw = draw;
    return count + trying.hudDrawn;
  });
  expect(drawn, 'pictures while nothing moves').toBe(0);

  // One finger drags: the ground stays under it, and nothing is chosen.
  let near: Hex | undefined;
  for (const hex of spots(VALLEY)) {
    const isBy = Math.abs(hex.r - VALLEY.keep.r) < 4 && Math.abs(hex.q - VALLEY.keep.q) < 4;
    if (!near && isBy && (await isInSight(page, hex))) near = hex;
  }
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
      await expect.poll(async () => apart(await where(page, near as Hex), goal), 'the ground slips').toBeLessThan(1);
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

  // They begin where one looks, which by the keep is far from where the enemies come from.
  await page.keyboard.press('h');
  await rests(page);
  const free = await freeOf(page);
  const middle = middleOf(free);
  let at: Hex | undefined;
  for (const key of [
    'ArrowRight',
    'ArrowRight',
    'ArrowUp',
    'ArrowUp',
    'ArrowUp',
    'ArrowUp',
    'ArrowLeft',
    'ArrowLeft',
  ]) {
    if (!at) {
      const cells = await Promise.all(spots(VALLEY).map(async (hex) => ({ hex, spot: await where(page, hex) })));
      at = cells.toSorted((a, b) => apart(a.spot, middle) - apart(b.spot, middle))[0]?.hex as Hex;
      expect(apart(await where(page, at), middle), 'it is in the middle').toBeLessThan(80);
    } else {
      const next = walk(VALLEY, at, key);
      if (!next) continue;
      at = next;
    }
    await page.keyboard.press(key);
    await rests(page);
    const spot = await where(page, at);
    const isWell = spot.x > free.x + 20 && spot.x < free.x + free.width - 20 && spot.y > free.y + 20;
    expect(isWell && spot.y < free.y + free.height - 20, `${hexKey(at)} is well on the screen`).toBe(true);
  }
  await named(page, /^Cung/).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#card')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(() => towers(page)).toEqual([hexKey(at as Hex)]);
}

/** What the ground shows for a chosen cell, which only a graphics card draws; and the arrow. */
async function onTheFirstLevel(page: Page, hand: Hand): Promise<void> {
  const road = FIRST.roads[0]?.cells ?? [];
  const free = spots(FIRST);
  const far = (a: Hex, b: Hex) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  // A cell beside the road, the road next to it, and the road beyond any reach, where it runs straight and so through the
  // middle of its cell.
  // The upper one, so that its card leaves the lower part of the land in sight.
  const chosen = free.filter((hex) => road.some((one) => far(one, hex) === 1)).toSorted((a, b) => a.r - b.r)[0] as Hex;
  const inside = road.find((one) => far(one, chosen) === 1);
  const outside = road.filter((one, i) => {
    const [before, after] = [road[i - 1], road[i + 1]];
    const isStraight = before && after && before.q + after.q === 2 * one.q && before.r + after.r === 2 * one.r;
    return isStraight && far(one, chosen) > 3;
  });
  if (!inside || outside.length === 0) throw new Error('no such road');
  // All of it is in sight, so two buttons lead nowhere: they are gone, and the land there can be touched.
  const gone = page.getByLabel('Cả bản đồ', { exact: true });
  await expect(gone).toBeHidden();
  const place = await page.locator('#nearer').boundingBox();
  if (!place) throw new Error('no buttons');
  // Below it on a screen that is higher than wide, and on this computer's too.
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [
    place.x + place.width / 2,
    place.y + place.height * 1.5,
  ] as const);
  expect(under, 'where a button was').toBe('board');
  // First it is chosen, for the land may glide a little to make room for its buttons.
  await hand.tap(page, await where(page, chosen));
  await expect(named(page, /^Cung/)).toBeVisible();
  await rests(page);
  await page.waitForTimeout(400);
  const points = await Promise.all([inside, chosen, ...outside].map((hex) => where(page, hex)));
  const plain = await colours(page, points);
  await named(page, /^Cung/).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#card')).toBeVisible();
  await page.waitForTimeout(400);
  const lit = await colours(page, points);
  const [red, , blue] = [0, 1, 2].map((i) => (lit[0]?.[i] ?? 0) - (plain[0]?.[i] ?? 0)) as [number, number, number];
  expect(red, 'the road in reach is lit').toBeGreaterThan(8);
  expect(red, 'and warmer').toBeGreaterThan(blue + 8);
  // Where neither the card nor a button lies over it.
  const bare = await page.evaluate(
    (all) => all.flatMap(({ x, y }, i) => (document.elementFromPoint(x, y)?.id === 'board' && i > 1 ? [i] : [])),
    points,
  );
  expect(bare.length, 'some of the road beyond is in sight').toBeGreaterThan(0);
  for (const i of bare) expect(lit[i], 'the road beyond is as it was').toEqual(plain[i]);
  expect(lit[1], 'a pale tower stands on the block').not.toEqual(plain[1]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  expect(await colours(page, points), 'all is as it was').toEqual(plain);
  await page.keyboard.press('Escape');
  await rests(page);

  // Enemies by the keep, out of sight: an arrow, which leads there and is gone then.
  await named(page, 'Lại gần').click();
  await named(page, 'Lại gần').click();
  const { x, y } = (await page.locator('#board').boundingBox()) ?? { x: 0, y: 0 };
  await hand.drag(
    page,
    [150, 220, 320].map((by) => ({ x: x + 30 + by / 2, y: y + by })),
    async () => {},
  );
  await hand.drag(
    page,
    [150, 220, 320].map((by) => ({ x: x + 30 + by / 2, y: y + by })),
    async () => {},
  );
  const arrow = named(page, 'Giặc sát thành');
  await expect(arrow).toBeHidden();
  await page.evaluate(() => {
    const spoken = document.querySelector('[aria-live]') as HTMLElement;
    new MutationObserver(() => {
      if (spoken.textContent === 'Giặc sát thành') spoken.dataset.told = `${Number(spoken.dataset.told ?? 0) + 1}`;
    }).observe(spoken, { childList: true });
  });
  for (const name of [horn(1), /^Tốc độ/, /^Tốc độ/]) await named(page, name).click();
  await expect(arrow).toBeVisible(A_WALK);
  // Slowly again, so that they still come when all is tried.
  await named(page, /^Tốc độ/).click();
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
      [arrow, ...['#nearer', '#farther', '#whole', '#speed', '#pause', '.small'].map((one) => page.locator(one))].map(
        (one) => one.boundingBox(),
      ),
    );
    if (!sign) throw new Error(`no arrow, ${right} ${down}`);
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
  expect(await page.locator('[aria-live]').getAttribute('data-told'), 'once in a wave').toBe('1');
  const away = await view(page);
  for (const how of ['touched', 'by a key', 'gone by itself'] as const) {
    await page.evaluate(({ x, z, cell }) => trying.scene.view.set({ x, z, cell }), away);
    await expect(arrow).toBeVisible();
    const button = await arrow.boundingBox();
    if (!button) throw new Error('no arrow');
    if (how === 'touched') await hand.tap(page, { x: button.x + button.width / 2, y: button.y + button.height / 2 });
    else await arrow.focus();
    if (how === 'by a key') await page.keyboard.press('Enter');
    if (how === 'gone by itself') await page.evaluate(() => trying.scene.view.goHome());
    await rests(page);
    await expect(arrow).toBeHidden();
    expect(await page.evaluate(() => document.activeElement?.id), `${how}: the keys are on the map`).toBe('board');
  }
  // In a very low window it is whole all the same.
  const { width } = page.viewportSize() ?? { width: 0 };
  await page.setViewportSize({ width, height: 330 });
  await page.evaluate(({ x, z, cell }) => trying.scene.view.set({ x, z, cell }), away);
  await expect(arrow).toBeVisible();
  await page.waitForTimeout(150);
  const [low, sign] = await Promise.all([page.locator('#board').boundingBox(), arrow.boundingBox()]);
  if (!low || !sign) throw new Error('no arrow in a low window');
  expect(sign.y, 'all of the arrow').toBeGreaterThanOrEqual(low.y);
  expect(sign.y + sign.height).toBeLessThanOrEqual(low.y + low.height);
}

/** A boss is named before its wave; when it comes that is said, and its bar stands beside all that stands at a cell. */
async function aBossComes(page: Page, hand: Hand): Promise<void> {
  await expect(page.locator('#coming')).toContainText('Đợt 1 · Mẹ Nhầy');
  await page.evaluate(() => {
    const spoken = document.querySelector('[aria-live]') as HTMLElement;
    new MutationObserver(() => {
      spoken.dataset.told = `${spoken.dataset.told ?? ''}|${spoken.textContent}`;
    }).observe(spoken, { childList: true });
  });
  // On the first land one row of cells lies where the bar will be.
  const [upper] = spots(FIRST).toSorted((a, b) => a.r - b.r);
  if (!upper) throw new Error('no cell');
  await page.locator('#wave').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#boss')).toHaveText('Mẹ Nhầy, còn 100 phần trăm máu');
  await expect(page.locator('[aria-live]')).toHaveAttribute('data-told', /\|Mẹ Nhầy đang tới\./);
  await hand.tap(page, await where(page, upper));
  await expect(named(page, /^Cung/)).toBeVisible();
  await rests(page);
  await named(page, /^Cung/).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#card')).toBeVisible();
  await rests(page);
  await page.waitForTimeout(400);
  const boxOf = async (id: string) => {
    const box = await page.locator(`#${id}`).boundingBox();
    if (!box) throw new Error(`no ${id}`);
    return box;
  };
  const bar = await boxOf('boss');
  for (const id of ['counts', 'waves', 'pause', 'speed', 'act-arrow', 'act-cannon', 'act-frost', 'card', 'nearer']) {
    const box = await boxOf(id);
    const isBeside =
      bar.x + bar.width <= box.x + 1 ||
      box.x + box.width <= bar.x + 1 ||
      bar.y + bar.height <= box.y + 1 ||
      box.y + box.height <= bar.y + 1;
    expect(isBeside, `the bar beside ${id}`).toBe(true);
  }
}

/** `node test/looking.ts "Chromium by touch" "by keys"` does that one only. */
const [only = '', onlyWhat = ''] = process.argv.slice(2);
const folder = mkdtempSync(join(tmpdir(), 'thu-thanh-'));
const file = join(folder, 'try.html');
writeFileSync(file, await tryPage());
try {
  await Promise.all(
    ENGINES.filter(({ name }) => name.includes(only)).map(async ({ name, engine, options, hand }) => {
      const browser = await engine.launch();
      const runs = [
        ['thung-lung', 'across the valley', {}, async (page: Page) => acrossTheValley(page, await hand(page))],
        ['thung-lung', 'by keys', {}, byKeys],
        // Without motion, so that two pictures of the same are the same.
        [
          'first&foes=60&lives=99',
          'on the first level',
          { reducedMotion: 'reduce' },
          async (page: Page) => onTheFirstLevel(page, await hand(page)),
        ],
        ['first&alone=mother', 'a boss comes', {}, async (page: Page) => aBossComes(page, await hand(page))],
        ['first&late=1', 'a drag cut short', {}, async (page: Page) => cutShort(page, await hand(page))],
        ['first&late=1', 'models late in a pause', { reducedMotion: 'reduce' }, lateInAPause],
        ['first&late=1', 'keys and the wheel', {}, keysAndWheel],
        ['first', 'what one can pay', {}, async (page: Page) => whatOneCanPay(page, await hand(page))],
        ...(options.hasTouch ? ([['first', 'acts by finger', {}, byFinger]] as const) : []),
        ...(name === 'Chromium by touch' ? ([['first', 'the card at once', {}, atOnce]] as const) : []),
        ...(name === 'Chromium by touch'
          ? []
          : ([
              [
                'first',
                'acts by pointing',
                {},
                async (page: Page) => byPointing(page, await (hand as (page: Page) => Promise<Hand>)(page)),
              ],
            ] as const)),
        ...(options.hasTouch
          ? ([
              ['first', 'acts where the block is', {}, staysAtItsBlock],
              ['thung-lung&late=1', 'acts when models come', {}, staysWhenModelsCome],
              ['first&forms=1&gold=900', 'takes a last form', {}, takesAForm],
              ['whole&bare=1', 'acts before the rest has come', {}, beforeTheRest],
            ] as const)
          : ([
              ['first', 'acts not by a double click', { viewport: { width: 1000, height: 560 } }, byDoubleClick],
            ] as const)),
        ['first', 'acts by numbers', {}, byNumbers],
        ['first', 'rests and goes on', {}, async (page: Page) => restsAndGoesOn(page, await hand(page))],
        ['first', 'the settings', {}, async (page: Page) => takesSettings(page, await hand(page))],
        ['first', 'the figures', {}, async (page: Page) => tellsWhatTowersDid(page, await hand(page))],
        ['first', 'the music', {}, async (page: Page) => playsMusic(page, await hand(page))],
        ['first', 'the sounds', {}, async (page: Page) => answersInSound(page, await hand(page))],
        ['first&lives=99', 'a slow device', {}, async (page: Page) => suitsSlowOnes(page, await hand(page))],
        ['first', 'the HUD at rest', {}, async (page: Page) => isDrawnWhenItChanges(page, await hand(page))],
        ['first', 'the HUD without its layer', {}, async (page: Page) => losesItsLayer(page, await hand(page))],
        ['first&lives=1', 'lost while dragging', {}, async (page: Page) => lostWhileDragging(page, await hand(page))],
      ] as const;
      for (const [land, what, more, run] of runs) {
        if (!what.includes(onlyWhat)) continue;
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
