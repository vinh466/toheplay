// From level to level in a real browser, on the page of roaming.ts: the real game with the sixteen lands, by touch and by
// mouse in Chromium, by mouse and tap in WebKit, and by keys: node test/travelling.ts. That a level leaves nothing on the graphics card is counted in leaving.ts for one play; here it is the whole
// page, with its HUD, its screens and its islands between two levels, and with who listens.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import type { JsonValue } from '@toheplay/game-sdk';
import { RULES } from '../rules/level.ts';
import { A_WALK, ENGINES, expect, type Hand, type Spot } from './hands.ts';
import { complaintsOf } from './page.ts';
import type { Given, Roaming } from './roaming.ts';
import { roamingPage } from './roaming-page.ts';

declare const roaming: Roaming;

interface Kept {
  readonly version: number;
  readonly hash: string;
  readonly speed: number;
  readonly lamps: Readonly<Record<string, readonly string[]>>;
  readonly game: {
    readonly level: string;
    readonly phase: string;
    readonly wave: number;
    readonly step: number;
    readonly towers: readonly { readonly kind: string; readonly q: number; readonly r: number }[];
  };
}
const kept = (page: Page) => page.evaluate(() => roaming.kept) as Promise<unknown> as Promise<Kept>;
const press = (page: Page, id: string) => page.locator(`#${id}`).click();
const has = (page: Page, id: string) => expect(page.locator(`#${id}`)).toHaveCount(1);
const says = (page: Page, id: string) => page.locator(`#${id}`).textContent();
const back = (page: Page) => page.evaluate(() => roaming.back());
const status = (page: Page) => page.getByRole('status').allTextContents();

/** A save with so many of the first levels held, and nothing under way. */
const held = (ids: readonly string[]): JsonValue => ({
  ...{ version: 3, rules: RULES, speed: 2, hash: null, game: null, settings: { all: {}, maps: {} } },
  lamps: Object.fromEntries(ids.map((id) => [id, ['held']])),
});
const IDS = [
  ...['first', 'ho-giua-lang', 'nga-ba', 'mong-ngua', 'doi-bac-thang', 'song-cau', 'duong-tach', 'hem-nui', 'quan-dao'],
  ...['bon-cua', 'cau-dai', 'hai-cang', 'rung-ram', 'thung-lung', 'dong-ho-cat', 'ngoi-sao'],
];

async function roam(browser: Browser, file: string, given: Given, options: Parameters<Browser['newContext']>[0]) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const complaints = complaintsOf(page);
  await page.addInitScript((own) => Object.assign(window, { given: own }), given as unknown);
  await page.goto(`${pathToFileURL(file)}`);
  await page.waitForFunction(() => 'roaming' in window);
  return { page, complaints, context };
}

/** A land that is new shows itself whole and then comes nearer; until it has, a tap leads there and chooses nothing. */
const rests = (page: Page) =>
  expect.poll(() => page.evaluate(() => roaming.game.scene.view.moving || roaming.game.scene.busy)).toBe(false);

/** Builds a tower on the best free cell of the open level that can be seen. */
async function build(page: Page, hand: Hand): Promise<void> {
  // Before the first thing one does nothing is kept.
  const towers = async () => ((await kept(page)) as Kept | null)?.game.towers ?? [];
  const built = await towers();
  await rests(page);
  const at = await page.evaluate((taken) => {
    const isInSight = ({ x, y }: { x: number; y: number }) => document.elementFromPoint(x, y)?.id === 'board';
    const free = roaming.free().filter(({ q, r }) => !taken.some((one) => one.q === q && one.r === r));
    return free.map(roaming.where).find(isInSight);
  }, built);
  if (!at) throw new Error('no free cell in sight');
  await hand.tap(page, at);
  await has(page, 'act-arrow');
  await press(page, 'act-arrow');
  await expect
    .poll(async () => {
      if ((await towers()).length > built.length) return true;
      if ((await page.locator('#act-arrow').count()) > 0) await press(page, 'act-arrow');
      return false;
    })
    .toBe(true);
}

/** From the land to an island by the pause, as a player goes: it asks once if a game is under way. */
async function sailTo(page: Page, index: number, isUnderWay: boolean): Promise<void> {
  await press(page, 'pause');
  await press(page, 'islands');
  await has(page, 'harbour');
  const at = async () => Number(await page.locator('[id^=isle-]').evaluateAll((all) => all.length));
  expect(await at()).toBeGreaterThan(0);
  const from = IDS.indexOf(await page.evaluate(() => roaming.game.level.id));
  for (let i = from; i !== index; i += Math.sign(index - from)) await press(page, index > from ? 'after' : 'before');
  if (isUnderWay && index !== from) {
    await press(page, 'sail');
    await expect.poll(() => says(page, 'sail')).toMatch(/^Bỏ ván dở\?/);
    // A double tap is no answer.
    await page.waitForTimeout(700);
  }
  await press(page, 'sail');
  await has(page, 'pause');
}

/**
 * Ten changes between lands of different size: the card and the page hold as much each time the first land is open again,
 * the save is that of the open level, and it was right when the other was left, in the middle of a wave too.
 */
async function tenLevels(page: Page, hand: Hand): Promise<void> {
  const levels = await page.evaluate(() => roaming.levels);
  await press(page, 'go');
  await has(page, 'pause');
  const measure = async () => {
    await rests(page);
    return page.evaluate(() => ({ held: roaming.held(), listeners: roaming.listeners() }));
  };
  const found: Awaited<ReturnType<typeof measure>>[] = [];
  let isUnderWay = false;
  for (const [change, index] of [0, 13, 0, 8, 0, 3, 0, 15, 0, 10, 0].entries()) {
    const level = levels[index];
    if (!level) throw new Error('no level');
    if (change > 0) await sailTo(page, index, isUnderWay);
    else if ((await page.evaluate(() => roaming.game.level.id)) !== level.id) await sailTo(page, index, false);
    await expect.poll(async () => (await kept(page)).game.level).toBe(level.id);
    const fresh = await kept(page);
    expect(fresh, level.id).toMatchObject({ version: 3, hash: level.hash, speed: 2, game: { wave: 0, towers: [] } });
    expect(Object.keys(fresh.lamps)).toHaveLength(IDS.length);
    if (index === 0) found.push(await measure());

    await build(page, hand);
    isUnderWay = true;
    // Every other one is left in the middle of a wave.
    if (change % 2 === 1) {
      await press(page, 'wave');
      await expect.poll(async () => (await kept(page)).game.step, A_WALK).toBeGreaterThan(0);
    }
    await press(page, 'pause');
    const left = await kept(page);
    expect(left).toMatchObject({ hash: level.hash, game: { level: level.id, wave: change % 2 } });
    expect(left.game.towers).toHaveLength(1);
    await press(page, 'on');
    await has(page, 'pause');
  }
  // The first time some things are still to come: pictures of towers, the islands' own shaders.
  const [, once, ...again] = found;
  expect(again).toHaveLength(4);
  for (const one of again) expect(one).toEqual(once);
}

/** What was left in the middle of a wave goes on from there, one touch after the title. */
async function goesOn(page: Page, hand: Hand): Promise<void> {
  await expect(page.locator('#go')).toHaveText(/^Chơi\. Hồ giữa làng/);
  await press(page, 'go');
  await build(page, hand);
  await press(page, 'wave');
  await expect.poll(async () => (await kept(page)).game.step, A_WALK).toBeGreaterThan(20);
  await press(page, 'pause');
  const save = await kept(page);
  expect(save.game.phase).toBe('wave');
  // The same page once more, with that save, as the hub opens it the next day.
  await page.addInitScript((own) => Object.assign(window, { given: { levels: 16, save: own } }), save as unknown);
  await page.reload();
  await page.waitForFunction(() => 'roaming' in window);
  await expect(page.locator('#go')).toHaveText(/^Chơi tiếp\. Hồ giữa làng · đợt 1\/\d+$/);
  const { step, towers } = save.game;
  await press(page, 'go');
  await expect.poll(async () => (await kept(page)).game.step, A_WALK).toBeGreaterThan(step);
  expect((await kept(page)).game).toMatchObject({ level: 'ho-giua-lang', wave: 1, towers: [{ kind: 'arrow' }] });
  expect(towers).toHaveLength(1);
}

/** Who was never here is in the first level at once, and each line of the lesson goes when it is done. */
async function theFirstTime(page: Page, hand: Hand): Promise<void> {
  await expect(page.locator('#go')).toHaveCount(0);
  await has(page, 'wave');
  await expect.poll(() => status(page)).toContain('Chạm một ô cỏ để xây tháp.');
  await rests(page);
  const at = await page.evaluate(() => roaming.free().map(roaming.where)[0]);
  await hand.tap(page, at as Spot);
  await expect.poll(() => status(page)).toContainEqual(expect.stringMatching(/^Chọn một tháp/));
  // A mouse that comes to a tower has its card at once, and then nothing more is said.
  await press(page, 'act-arrow');
  if ((await page.locator('#act-arrow').count()) > 0) {
    await expect.poll(() => status(page)).not.toContainEqual(expect.stringMatching(/^Chọn một tháp/));
    await press(page, 'act-arrow');
  }
  await expect.poll(() => status(page)).toContain('Xây thêm, hoặc thổi tù và gọi đợt đầu.');
  await press(page, 'wave');
  await expect.poll(() => status(page)).not.toContainEqual(expect.stringMatching(/^Xây thêm/));
}

/** A level that is won lights its lamps and leads on; what is lost tells who got through. Back is never more than three. */
async function theEnd(page: Page, hand: Hand): Promise<void> {
  await build(page, hand);
  await build(page, hand);
  await press(page, 'wave');
  await expect(page.locator('#next'), 'it was won').toHaveText(/Hồ giữa làng$/, A_WALK);
  expect((await kept(page)).lamps).toEqual({ first: ['held', 'whole'] });
  // A finger that was on its way when it came does nothing.
  await page.waitForTimeout(600);
  await press(page, 'next');
  await expect.poll(async () => (await kept(page)).game.level).toBe('ho-giua-lang');
  await has(page, 'pause');
  const leaves = async () => {
    let steps = 1;
    while (await back(page)) steps += 1;
    return steps;
  };
  expect(await leaves(), 'land, pause, out').toBe(2);
  await press(page, 'islands');
  await has(page, 'harbour');
  expect(await leaves(), 'islands, title, out').toBe(2);
  await press(page, 'settings');
  await has(page, 'back');
  expect(await leaves(), 'settings, title, out').toBe(2);
}

async function lost(page: Page): Promise<void> {
  await press(page, 'wave');
  await expect(page.locator('#again')).toHaveCount(1, A_WALK);
  await expect.poll(() => page.locator('#next').count()).toBe(0);
  const told = await page.locator('[id^=through-]').allTextContents();
  expect(told.join(' ')).toMatch(/^\d+ Lính\. .+\. .+\.$/);
  await page.waitForTimeout(600);
  await press(page, 'again');
  await has(page, 'wave');
  expect((await kept(page)).game).toMatchObject({ level: 'first', wave: 0 });
}

/** All of it without a finger: from the title to an island and into its level, and out again. */
async function byKeysAlone(page: Page): Promise<void> {
  const focused = () => page.evaluate(() => document.activeElement?.id);
  const goTo = async (id: string) => {
    for (let i = 0; i < 20 && (await focused()) !== id; i++) await page.keyboard.press('Tab');
    expect(await focused()).toBe(id);
  };
  await goTo('islands');
  await page.keyboard.press('Enter');
  await expect.poll(focused).toBe('sail');
  const name = () => says(page, 'harbour');
  const before = await name();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(name).not.toBe(before);
  await page.keyboard.press('ArrowRight');
  await expect.poll(name).toBe(before);
  await page.keyboard.press('Escape');
  await expect.poll(focused).toBe('islands');
  await page.keyboard.press('Enter');
  await expect.poll(focused).toBe('sail');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await has(page, 'pause');
  await goTo('coming');
  await page.keyboard.press('Enter');
  await expect.poll(focused).toBe('seen');
  await page.keyboard.press('Escape');
  await expect.poll(focused).toBe('coming');
}

/** The sea by a finger or a mouse: a drag leads to the next island, and a tap chooses the one under it. */
async function overTheSea(page: Page, hand: Hand): Promise<void> {
  await press(page, 'islands');
  await has(page, 'harbour');
  const picked = () => says(page, 'harbour');
  await expect.poll(picked).toMatch(/^Đảo 12 trên 16\. Hải cảng/);
  const box = await page.locator('.sea').boundingBox();
  if (!box) throw new Error('no sea');
  const isUpright = box.height > box.width;
  const from = { x: box.width * 0.3, y: box.height * (isUpright ? 0.2 : 0.3) };
  // Upright the way goes up, so the sea is drawn down for what comes next; lying to the left for what was before.
  const ways = [0.05, 0.1, 0.16, 0.22].map((by) =>
    isUpright ? { x: from.x, y: from.y + by * box.height } : { x: from.x + by * box.width, y: from.y },
  );
  // Drawn, not thrown, so it rests at each place: how far a throw goes is in islands.test.ts.
  await hand.drag(page, [from, ...ways], () => page.waitForTimeout(150));
  await expect.poll(picked).toMatch(isUpright ? /^Đảo 13 trên 16/ : /^Đảo 11 trên 16/);
  // The name of the one before stands on the sea and is a button; its land above the name is the sea itself.
  const other = page.locator('#isle-11');
  await expect(other).toHaveCount(1);
  await page.waitForTimeout(900);
  const name = await other.boundingBox();
  if (!name) throw new Error('no name');
  await hand.tap(page, { x: name.x + name.width / 2, y: name.y - 50 });
  await expect.poll(picked).toMatch(/^Đảo 12 trên 16\. Hải cảng/);
}

type Walk = readonly [what: string, given: Given, more: object, run: (page: Page, hand: Hand) => Promise<void>];
const OPEN = held(IDS);
const TRAVELS: readonly Walk[] = [
  ['ten levels', { levels: 16, save: OPEN }, { reducedMotion: 'reduce' }, tenLevels],
  ['a level that goes on', { levels: 16, save: held(['first']) }, {}, goesOn],
  ['the first time', { levels: 16 }, {}, theFirstTime],
  ['the end of a level', { levels: 16, waves: 1 }, {}, theEnd],
  ['a level that is lost', { levels: 16, waves: 2, lives: 2 }, {}, lost],
  ['the islands by keys', { levels: 16, save: held(IDS.slice(0, 3)) }, {}, byKeysAlone],
  ['over the sea', { levels: 16, save: held(IDS.slice(0, 11)) }, {}, overTheSea],
];

/** `node test/travelling.ts "WebKit" "ten levels"` does that one only. */
const [only = '', onlyWhat = ''] = process.argv.slice(2);
const folder = mkdtempSync(join(tmpdir(), 'thu-thanh-'));
const file = join(folder, 'roaming.html');
writeFileSync(file, await roamingPage());
try {
  await Promise.all(
    ENGINES.filter(({ name }) => name.includes(only)).map(async ({ name, engine, options, hand }) => {
      const browser = await engine.launch();
      for (const [what, given, more, run] of TRAVELS) {
        if (!what.includes(onlyWhat)) continue;
        const { page, complaints, context } = await roam(browser, file, given, { ...options, ...more });
        try {
          await run(page, await hand(page));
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
