// From level to level in a real browser, on the page of roaming.ts: the real game with the sixteen lands, by touch and by
// mouse in Chromium, by mouse and tap in WebKit, and by keys: node test/travelling.ts. That a level leaves nothing on the graphics card is counted in leaving.ts for one play; here it is the whole
// page, with its HUD, its screens and its islands between two levels, and with who listens.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import type { JsonValue } from '@toheplay/game-sdk';
import { command, newGame, step } from '../rules/game.ts';
import { RULES } from '../rules/level.ts';
import { spots } from './bot.ts';
import { A_WALK, byMouse, ENGINES, expect, type Hand, type Spot } from './hands.ts';
import { campaignOf } from './lands.ts';
import { complaintsOf } from './page.ts';
import type { Given, Roaming } from './roaming.ts';
import { roamingPage } from './roaming-page.ts';
import { sketches } from './sketches.ts';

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

/** Nothing under the cloud between two pictures is touched before it has gone. */
const clears = (page: Page) => expect(page.locator('.veil:not([hidden])')).toHaveCount(0);

/** A land that is new shows itself whole and then comes nearer; until it has, a tap leads there and chooses nothing. */
async function rests(page: Page): Promise<void> {
  await clears(page);
  await expect.poll(() => page.evaluate(() => roaming.game.scene.view.moving || roaming.game.scene.busy)).toBe(false);
}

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
  // The last one first: beside it lies the land that is still to come, with the one light no other island has.
  for (const [change, index] of [0, 15, 0, 8, 0, 3, 0, 13, 0, 10, 0].entries()) {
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
      // On one of them it is left with a boss on its road.
      if (level.id === 'mong-ngua') {
        await expect(page.locator('#boss')).toHaveText(/^Mẹ Nhầy, còn \d+ phần trăm máu$/, A_WALK);
        expect(await told(page)).toContain('Mẹ Nhầy đang tới.');
      }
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
  // Who begins anew has built before.
  await press(page, 'pause');
  await press(page, 'again');
  await page.waitForTimeout(700);
  await press(page, 'again');
  await expect.poll(async () => (await kept(page)).game).toMatchObject({ wave: 0, towers: [] });
  await rests(page);
  expect(await status(page)).not.toContain('Chạm một ô cỏ để xây tháp.');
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

/** "Khó" is chosen on the plate: it is remembered, the game is that strong, and its lamp burns when the keep was held. */
async function atHard(page: Page, hand: Hand): Promise<void> {
  const isOn = (id: string) => page.locator(`#grade-${id}`).getAttribute('aria-pressed');
  await press(page, 'pause');
  await press(page, 'islands');
  await has(page, 'harbour');
  await clears(page);
  expect([await isOn('easy'), await isOn('middle'), await isOn('hard')]).toEqual(['false', 'true', 'false']);
  await press(page, 'grade-hard');
  await expect.poll(() => isOn('hard')).toBe('true');
  expect(await isOn('middle')).toBe('false');
  await press(page, 'sail');
  // One more than holds this wave at "Vừa".
  for (let i = 0; i < 3; i++) await build(page, hand);
  expect(await kept(page)).toMatchObject({ grade: 'hard', game: { level: 'first', grade: { id: 'hard' } } });
  await press(page, 'wave');
  await expect(page.locator('#next'), 'it was won').toHaveCount(1, A_WALK);
  expect((await kept(page)).lamps).toEqual({ first: ['held', 'whole', 'hard'] });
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
  // The keys are on a name, and the view goes on until it has left the glass.
  await goTo('isle-2');
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(60);
  }
  await expect(page.locator('#isle-2')).toHaveCount(0);
  expect(await focused()).toBe('sail');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(name).toBe(before);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await has(page, 'pause');
  await goTo('coming');
  await page.keyboard.press('Enter');
  await expect.poll(focused).toBe('seen');
  await page.keyboard.press('Escape');
  await expect.poll(focused).toBe('coming');
}

/** The land answers to its keys as soon as it stands there, whoever has them: nobody clicks on it first. */
async function keysAtOnce(page: Page): Promise<void> {
  const focused = () => page.evaluate(() => document.activeElement?.id);
  const seen = () =>
    page.evaluate(() => {
      const { view } = roaming.game.scene;
      return { x: view.goal.x, cell: view.goal.cell, isWhole: view.isWhole };
    });
  const answers = async (when: string) => {
    await rests(page);
    const before = await seen();
    await page.keyboard.press('+');
    await expect.poll(async () => (await seen()).cell, `${when}: nearer`).toBeGreaterThan(before.cell * 1.05);
    await rests(page);
    const { x, cell } = await seen();
    await page.keyboard.down('KeyA');
    await expect.poll(async () => Math.abs((await seen()).x - x), `${when}: along`).toBeGreaterThan(0.2);
    await page.keyboard.up('KeyA');
    await page.keyboard.press('-');
    await expect.poll(async () => (await seen()).cell, `${when}: farther`).toBeLessThan(cell);
    await page.keyboard.press('0');
    await expect.poll(async () => (await seen()).isWhole, `${when}: all of it`).toBe(true);
    await rests(page);
  };
  // Who listens hears a button's name there, and the first Tab goes on from it.
  await press(page, 'go');
  await expect.poll(focused).toBe('pause');
  await answers('from the title by mouse');
  await press(page, 'speed');
  expect(await focused()).toBe('speed');
  await answers('after a button');
  await press(page, 'pause');
  await expect.poll(focused).toBe('on');
  await page.keyboard.press('Enter');
  await expect.poll(focused).toBe('pause');
  await answers('after a pause by keys');
  // An arrow is on the map from then on: Enter shall not press what was pressed before.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.locator('[id^=act-]').count()).toBeGreaterThan(0);
  expect(await focused()).toBe('board');
  await page.keyboard.press('Escape');
  await expect.poll(() => page.locator('[id^=act-]').count()).toBe(0);
  const next = [];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Tab');
    next.push(await focused());
  }
  expect(next, 'the pause is near').toContain('pause');
}

/** The sea by a finger or a mouse: a drag leads to the next island, also one that begins on a name; a tap chooses the one
 * under it; and what leads to the neighbours stays where it is, so one may tap there again and again. */
async function overTheSea(page: Page, hand: Hand): Promise<void> {
  await press(page, 'islands');
  await has(page, 'harbour');
  const picked = () => says(page, 'harbour');
  await expect.poll(picked).toMatch(/^Đảo 12 trên 16\. Hải cảng/);
  await clears(page);
  const box = await page.locator('.sea').boundingBox();
  if (!box) throw new Error('no sea');
  const isUpright = box.height > box.width;
  const middleOf = async (id: string) => {
    const at = await page.locator(`#${id}`).boundingBox();
    if (!at) throw new Error(`no ${id}`);
    return { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  };
  const from = await middleOf('isle-11');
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
  // Beside the names the sea is drawn as it always was.
  const beside = { x: box.width * (isUpright ? 0.1 : 0.3), y: box.height * (isUpright ? 0.2 : 0.3) };
  await page.waitForTimeout(900);
  const [dx, dy] = [(ways.at(-1)?.x ?? 0) - from.x, (ways.at(-1)?.y ?? 0) - from.y];
  const steps = [0, 0.25, 0.5, 0.75, 1].map((part) => ({ x: beside.x + part * dx, y: beside.y + part * dy }));
  await hand.drag(page, steps, () => page.waitForTimeout(150));
  await expect.poll(picked).toMatch(isUpright ? /^Đảo 13 trên 16/ : /^Đảo 11 trên 16/);
  // The name itself is a button still.
  await page.waitForTimeout(900);
  await hand.tap(page, await middleOf('isle-11'));
  await expect.poll(picked).toMatch(/^Đảo 12 trên 16\. Hải cảng/);

  // From here on the islands are closed.
  const [before, after] = [await middleOf('before'), await middleOf('after')];
  for (const at of [13, 14, 15, 16]) {
    await hand.tap(page, after);
    await expect.poll(picked).toContain(`Đảo ${at} trên 16`);
  }
  for (const at of [15, 14, 13, 12, 11]) {
    await hand.tap(page, before);
    await expect.poll(picked).toContain(`Đảo ${at} trên 16`);
  }
  expect([await middleOf('before'), await middleOf('after')]).toEqual([before, after]);
}

/** Two touches at one place with nothing between them, as a finger slips. Gives the id of what the second pressed. */
async function tapTwice(page: Page, hand: Hand, id: string): Promise<string> {
  const box = await page.locator(`#${id}`).boundingBox();
  if (!box) throw new Error(`no ${id}`);
  await clears(page);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const heard = await page.evaluateHandle(() => {
    const told = { downs: [] as number[], clicks: [] as string[] };
    addEventListener('pointerdown', () => told.downs.push(performance.now()), true);
    const nameOf = (what: Element) => (what.closest('.veil') ? 'veil' : what.id);
    addEventListener('click', ({ target }) => told.clicks.push(nameOf(target as Element)), true);
    return told;
  });
  if (hand.tap === byMouse.tap) await page.mouse.dblclick(x, y);
  else await Promise.all([hand.tap(page, { x, y }), hand.tap(page, { x, y })]);
  await expect.poll(() => heard.evaluate(({ downs }) => downs.length)).toBe(2);
  // WebKit makes no click of the second if what it went down on has gone meanwhile.
  await page.waitForTimeout(100);
  const { downs, clicks } = await heard.jsonValue();
  const [first = 0, second = 0] = downs;
  expect(clicks[0]).toBe(id);
  // On a machine that is busy the second may come so late that it is a touch of its own, and then it does what it says.
  return second - first < 300 ? (clicks[1] ?? 'nothing') : 'too late';
}

/** What comes under the finger after the first half of a double tap is not pressed by the second. */
async function twiceAtOnce(page: Page, hand: Hand): Promise<void> {
  const save = await kept(page);
  const found: string[] = [];
  for (const [width, height] of [
    [360, 780],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    for (const id of ['islands', 'settings']) {
      const on = await tapTwice(page, hand, id);
      found.push(`${width} ${id}: ${on}`);
      if (on === 'too late') return;
      await has(page, id === 'islands' ? 'harbour' : 'set-size');
      // Longer than the way down to an island takes.
      await page.waitForTimeout(900);
      if (id === 'islands') expect(await says(page, 'harbour'), found.join(', ')).toMatch(/^Đảo 9 trên 16/);
      expect(await kept(page), found.join(', ')).toEqual(save);
      await press(page, 'back');
      await has(page, 'go');
    }
  }
  await page.setViewportSize({ width: 360, height: 780 });
  await press(page, 'go');
  await has(page, 'coming');
  await rests(page);
  const on = await tapTwice(page, hand, 'coming');
  found.push(`coming: ${on}`);
  if (on === 'too late') return;
  await has(page, 'seen');
  await page.waitForTimeout(400);
  expect((await kept(page)).game.wave, found.join(', ')).toBe(0);
  // Else this walk proves nothing. On the way to the islands the cloud takes it.
  if (!found.some((one) => one.endsWith('nothing')))
    expect(found).toEqual(expect.arrayContaining(['360 islands: veil', 'coming: wave']));
  const horn = await page.locator('#wave').boundingBox();
  if (!horn) throw new Error('no horn');
  await hand.tap(page, { x: horn.x + horn.width / 2, y: horn.y + horn.height / 2 });
  await expect.poll(async () => (await kept(page)).game.wave).toBe(1);
}

/** The hub has the game stand still on the way down to an island, and the glass is turned meanwhile. */
async function stoppedOnTheWay(page: Page): Promise<void> {
  await press(page, 'islands');
  await has(page, 'harbour');
  await page.waitForTimeout(700);
  await page.evaluate(async () => {
    document.getElementById('sail')?.click();
    // Two pictures, so that it is on its way.
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    roaming.pause();
  });
  // Longer than the way takes.
  await page.waitForTimeout(900);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(400);
  await page.evaluate(() => roaming.resume());
  await has(page, 'pause');
  await has(page, 'wave');
}

/** The title drifts, but not while the hub has it stand still; and who plays has the land as it is, and no cloud on it. */
async function lives(page: Page): Promise<void> {
  const board = () => page.evaluate(() => (document.querySelector('.board') as HTMLElement).style.transform);
  const passes = page.locator('.living');
  await expect(passes).toBeVisible();
  await expect.poll(board).toMatch(/translate.*scale/);
  const before = await board();
  await expect.poll(board).not.toBe(before);
  await page.evaluate(() => roaming.pause());
  await page.waitForTimeout(100);
  const stopped = await board();
  await page.waitForTimeout(400);
  expect(await board(), 'nobody sees it').toBe(stopped);
  await page.evaluate(() => roaming.resume());
  await expect.poll(board).not.toBe(stopped);
  await press(page, 'go');
  await has(page, 'pause');
  await expect(passes).toBeHidden();
  expect(await board()).toBe('');
}
/** Who wants no motion has the title of always. */
async function standsStill(page: Page): Promise<void> {
  await has(page, 'islands');
  await page.waitForTimeout(700);
  await expect(page.locator('.living')).toHaveCount(0);
  expect(await page.evaluate(() => (document.querySelector('.board') as HTMLElement).style.transform)).toBe('');
}

/** Presses one after another in the page, from the first picture on in which it is time: from outside it would come too
 * late. Says whether the title was still seen at the last of them. */
const onceIn = (page: Page, when: 'the cloud opens' | 'the title moves', ids: readonly string[]) =>
  page.evaluate(
    async ([isCloud, pressed]) => {
      const picture = () => new Promise(requestAnimationFrame);
      const isTime = () => {
        const { hidden, style } = document.querySelector('.veil') as HTMLElement;
        const { transform } = (document.querySelector('.board') as HTMLElement).style;
        // So far that one would see it jump.
        return isCloud
          ? !hidden && style.pointerEvents === 'none'
          : Number(transform.match(/scale\((.+)\)/)?.[1]) > 1.02;
      };
      while (!isTime()) await picture();
      let isSeen = false;
      for (const id of pressed) {
        isSeen = !(document.querySelector('.living') as HTMLElement).hidden;
        document.getElementById(id)?.click();
        for (let i = 0; i < 2; i++) await picture();
      }
      return isSeen;
    },
    [when === 'the cloud opens', ids] as const,
  );

/** Who presses while a cloud still opens, or goes on before the title has gone: nothing of it stays over the land or the sea. */
async function inAHurry(page: Page): Promise<void> {
  const title = page.locator('.living');
  const board = () => page.evaluate(() => (document.querySelector('.board') as HTMLElement).style.transform);
  await expect(title).toBeVisible();
  await press(page, 'islands');
  await has(page, 'harbour');
  await clears(page);
  await press(page, 'back');
  await onceIn(page, 'the cloud opens', ['go']);
  await has(page, 'pause');
  await expect(title).toBeHidden();
  expect(await board()).toBe('');

  await press(page, 'pause');
  await press(page, 'islands');
  await has(page, 'harbour');
  await clears(page);
  await press(page, 'back');
  await has(page, 'go');
  await clears(page);
  expect(await onceIn(page, 'the title moves', ['go', 'pause', 'islands']), 'it was still going').toBe(true);
  await has(page, 'harbour');
  await clears(page);
  await expect(title).toBeHidden();
  expect(await board()).toBe('');
  // And the page around it is the sea's, not that of the land's hour.
  const around = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const atSea = await around();
  await press(page, 'sail');
  await rests(page);
  expect(await around()).not.toBe(atSea);
}

/** A game under way is as near by way of the islands as straight from the title; and who waits hears what came of it. */
async function goesOnFromTheSea(page: Page): Promise<void> {
  await page.setViewportSize({ width: 360, height: 780 });
  const cell = () => page.evaluate(() => roaming.game.scene.view.view.cell);
  await press(page, 'go');
  await rests(page);
  const near = await cell();
  expect(near).toBeGreaterThan(40);
  await press(page, 'pause');
  await press(page, 'islands');
  await has(page, 'harbour');
  await clears(page);
  await press(page, 'back');
  await has(page, 'go');
  await clears(page);
  expect(await cell(), 'the title has all of the land').toBeLessThan(near * 0.7);
  const heard = await page.evaluateHandle(async () => {
    const lines: string[] = [];
    const voice = document.querySelector('[aria-live]');
    // Each of them, for both may be said with one picture.
    const hear = (all: MutationRecord[]) => {
      for (const { addedNodes } of all) for (const { textContent } of addedNodes) lines.push(textContent ?? '');
    };
    if (voice) new MutationObserver(hear).observe(voice, { childList: true });
    document.getElementById('islands')?.click();
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    // A slow phone: nothing goes on for longer than one waits without a word.
    for (const until = performance.now() + 900; performance.now() < until; );
    return lines;
  });
  await has(page, 'harbour');
  await clears(page);
  expect(await heard.jsonValue()).toEqual([LOADING, expect.stringMatching(/^Đảo 4 trên 16/)]);
  await expect(page.locator('#sail')).toHaveText(/^Chơi tiếp/);
  await press(page, 'sail');
  await has(page, 'pause');
  await rests(page);
  expect(await cell()).toBeCloseTo(near, 1);
}

/** A game from a newer version is still there for the phone that knows it, until something is done here. */
async function strandedOne(page: Page, hand: Hand): Promise<void> {
  const { game } = await kept(page);
  await expect(page.locator('#go')).toHaveText(/^Chơi\./);
  await press(page, 'leave');
  expect(await kept(page)).toEqual(NEWER);
  await press(page, 'settings');
  await press(page, 'set-size');
  const { settings, ...rest } = (await kept(page)) as unknown as Record<string, unknown>;
  expect(settings).not.toEqual(NEWER.settings);
  expect({ ...rest, settings: NEWER.settings }).toEqual(NEWER);
  await press(page, 'back');
  await press(page, 'go');
  await has(page, 'pause');
  expect((await kept(page)).game, 'a level was only opened').toEqual(game);
  await build(page, hand);
  expect(await kept(page)).toMatchObject({ best: NEWER.best, game: { wave: 0, towers: [{ kind: 'arrow' }] } });
}
const NEWER = {
  ...{ version: 5, rules: RULES + 1, speed: 2, hash: 'a'.repeat(64), settings: { all: {}, maps: {} } },
  lamps: { first: ['held'] },
  game: { level: 'sky-islands', phase: 'wave', wave: 3, towers: [], clouds: 7 },
  best: { first: 17 },
};

/** The levels after the first come, or do not. */
const answer = (page: Page, how: 'come' | 'fail') => page.evaluate((own) => roaming.answer(own), how);
const LOADING = 'Đang tải…';
const NO_ISLANDS = 'Chưa tải được các đảo. Có mạng thì thử lại nhé.';
/** What is said aloud, and what the HUD's line says. */
const told = (page: Page) => page.locator('[aria-live], [role=status]').allTextContents();
const levelOf = (page: Page) => page.evaluate(() => roaming.game.level.id);

/** The first three islands held, and a game under way on the fourth: a tower stands. */
function farOut(): JsonValue {
  const level = campaignOf(16, sketches())[3];
  if (!level) throw new Error('no fourth level');
  const game = newGame(level);
  const { q, r } = spots(level.map)[0] ?? { q: 0, r: 0 };
  command(level, game, { type: 'build', player: 0, q, r, kind: 'arrow' });
  return { ...(held(IDS.slice(0, 3)) as object), hash: level.hash, game } as unknown as JsonValue;
}
const FAR = farOut();

/** Who left a game on another island sees it on the title as soon as its land is here. */
async function comesLate(page: Page): Promise<void> {
  await expect(page.locator('#go')).toHaveText(/^Chơi lại\. Đảo nhỏ$/);
  await expect.poll(() => told(page)).toContain(LOADING);
  expect(await answer(page, 'come')).toBeGreaterThan(0);
  await expect(page.locator('#go')).toHaveText(/^Chơi tiếp\. Vịnh móng ngựa · đợt 1\/\d+$/);
  expect(await levelOf(page)).toBe('mong-ngua');
  await expect.poll(() => told(page)).toContainEqual(expect.stringMatching(/^Chơi tiếp\. Vịnh/));
  await press(page, 'leave');
  expect(await kept(page)).toEqual(FAR);
  await press(page, 'go');
  await has(page, 'wave');
  await press(page, 'wave');
  await expect.poll(async () => (await kept(page)).game.wave).toBe(1);
  expect((await kept(page)).game).toMatchObject({ level: 'mong-ngua', towers: [{ kind: 'arrow' }] });
}

/** The others do not come. The first level can be played, and the game on the fourth is still there afterwards. */
async function neverComes(page: Page, hand: Hand): Promise<void> {
  await answer(page, 'fail');
  await expect.poll(() => told(page)).toContain(NO_ISLANDS);
  await press(page, 'go');
  await has(page, 'pause');
  await rests(page);
  const at = await page.evaluate(() => roaming.free().map(roaming.where)[0]);
  await hand.tap(page, at as Spot);
  await has(page, 'act-arrow');
  await press(page, 'act-arrow');
  await expect
    .poll(async () => {
      if ((await told(page)).includes('Chưa lưu được ván này.')) return true;
      if ((await page.locator('#act-arrow').count()) > 0) await press(page, 'act-arrow');
      return false;
    })
    .toBe(true);
  await press(page, 'wave');
  await press(page, 'pause');
  expect(await kept(page)).toEqual(FAR);
  // Asked for again, and again it does not come; then it does.
  await press(page, 'islands');
  await expect.poll(() => told(page)).toContain(LOADING);
  expect(await answer(page, 'fail')).toBeGreaterThan(0);
  await expect.poll(() => told(page)).toContain(NO_ISLANDS);
  await has(page, 'aside');
  await press(page, 'islands');
  await expect.poll(() => answer(page, 'come')).toBeGreaterThan(0);
  // The game on the first island is under way, and who gives it up for another is asked.
  await expect(page.locator('#harbour')).toHaveText(/^Đảo 1 trên 16/);
  await press(page, 'after');
  await press(page, 'sail');
  await expect.poll(() => says(page, 'sail')).toMatch(/^Bỏ ván dở\?/);
  await page.waitForTimeout(700);
  await press(page, 'sail');
  await has(page, 'pause');
  expect(await kept(page)).toEqual(FAR);
  // Nothing was done here yet, so the one that waited is under way again.
  await press(page, 'pause');
  await press(page, 'islands');
  await expect(page.locator('#harbour')).toHaveText(/^Đảo 4 trên 16/);
  await expect(page.locator('#sail')).toHaveText(/^Chơi tiếp/);
  await press(page, 'sail');
  await expect.poll(() => levelOf(page)).toBe('mong-ngua');
  await has(page, 'wave');
  expect(await kept(page)).toEqual(FAR);
}

/** Who comes for the first time needs no other level until the first is won. */
async function firstAlone(page: Page, hand: Hand): Promise<void> {
  expect(await levelOf(page)).toBe('first');
  await has(page, 'wave');
  expect(await told(page)).not.toContain(LOADING);
  await answer(page, 'fail');
  await build(page, hand);
  await build(page, hand);
  await press(page, 'wave');
  await expect(page.locator('#ending')).toHaveText(/^Giữ được thành! Còn \d+ mạng sau 1 đợt\.$/, A_WALK);
  await expect(page.locator('#next')).toHaveCount(0);
  expect((await kept(page)).lamps).toEqual({ first: ['held', 'whole'] });
  // The end has asked for them again.
  expect(await answer(page, 'come')).toBeGreaterThan(0);
  await expect(page.locator('#next')).toHaveText(/Hồ giữa làng$/);
  await page.waitForTimeout(600);
  await press(page, 'next');
  await expect.poll(() => levelOf(page)).toBe('ho-giua-lang');
  await expect.poll(async () => (await kept(page)).game.level).toBe('ho-giua-lang');
}

/** A game on a level that nobody here knows: that is told only when all levels are here. */
async function knownToNobody(page: Page): Promise<void> {
  const dropped = expect.stringMatching(/^Luật chơi vừa đổi/);
  await expect.poll(() => told(page)).toContain(LOADING);
  expect(await told(page)).not.toContainEqual(dropped);
  await answer(page, 'come');
  await expect(page.locator('#go')).toHaveText(/^Chơi\. Hồ giữa làng$/);
  await expect.poll(() => told(page)).toContainEqual(dropped);
  expect(await levelOf(page)).toBe('ho-giua-lang');
  await press(page, 'leave');
  expect(await kept(page)).toEqual(NEWER);
}

/** The game is left when a boss is nearly down, with towers enough at its road. */
function nearlyDown(): JsonValue {
  const level = campaignOf(16, sketches())[3];
  if (!level) throw new Error('no fourth level');
  const game = { ...newGame(level), gold: [2000] };
  for (const { q, r } of spots(level.map).slice(0, 12))
    command(level, game, { type: 'build', player: 0, q, r, kind: 'arrow' });
  command(level, game, { type: 'wave', player: 0 });
  const boss = () => game.foes.find(({ kind }) => kind === 'mother');
  for (let i = 0; i < 5000 && (boss()?.health ?? 1) > (boss()?.maxHealth ?? 1) * 0.3; i++) step(level, game);
  if (!boss()) throw new Error('the boss is not on its road');
  return { ...(held(IDS.slice(0, 3)) as object), hash: level.hash, game } as unknown as JsonValue;
}

/** Who only hears it is told of a boss: once that it is here, when the game goes on, and when it falls. */
async function hearsOfIt(page: Page): Promise<void> {
  await expect(page.locator('#go')).toHaveText(/^Chơi tiếp\. Vịnh móng ngựa · đợt 1\/\d+$/);
  // Its model did not come. It is played as a plain shape, and asked for again below.
  const asked = () => page.evaluate(() => roaming.asked);
  await expect.poll(asked).toBe(1);
  const heard = await page.evaluateHandle(() => {
    const lines: string[] = [];
    const voice = document.querySelector('[aria-live]');
    if (voice) new MutationObserver(() => lines.push(voice.textContent ?? '')).observe(voice, { childList: true });
    return lines;
  });
  const ofIt = async () => (await heard.jsonValue()).filter((line) => line.startsWith('Mẹ Nhầy'));
  const [here, down] = [expect.stringMatching(/^Mẹ Nhầy, còn (5|10|15|20|25|30) phần trăm máu$/), 'Mẹ Nhầy đã gục.'];
  await press(page, 'go');
  await expect.poll(ofIt).toEqual([here]);
  await press(page, 'pause');
  await press(page, 'on');
  await expect.poll(async () => (await ofIt()).at(-1), A_WALK).toBe(down);
  expect(await ofIt(), 'it is not said again after a pause').toEqual([here, down]);
  await press(page, 'pause');
  await press(page, 'again');
  await page.waitForTimeout(700);
  await press(page, 'again');
  await has(page, 'wave');
  expect(await asked(), 'the level began again').toBe(2);
  await press(page, 'wave');
  await expect.poll(asked, 'a wave was called').toBe(3);
  await expect.poll(ofIt, A_WALK).toEqual([here, down, 'Mẹ Nhầy đang tới.']);
}

type Walk = readonly [what: string, given: Given, more: object, run: (page: Page, hand: Hand) => Promise<void>];
const OPEN = held(IDS);
const TRAVELS: readonly Walk[] = [
  ['ten levels', { levels: 16, save: OPEN }, { reducedMotion: 'reduce' }, tenLevels],
  ['a level that goes on', { levels: 16, save: held(['first']) }, {}, goesOn],
  ['the first time', { levels: 16 }, {}, theFirstTime],
  ['the end of a level', { levels: 16, waves: 1 }, {}, theEnd],
  ['at another strength', { levels: 16, waves: 1 }, {}, atHard],
  ['a level that is lost', { levels: 16, waves: 2, lives: 2 }, {}, lost],
  ['the islands by keys', { levels: 16, save: held(IDS.slice(0, 3)) }, {}, byKeysAlone],
  ['the land by its keys', { levels: 16, save: held(IDS.slice(0, 3)) }, {}, keysAtOnce],
  ['over the sea', { levels: 16, save: held(IDS.slice(0, 11)) }, {}, overTheSea],
  ['two taps at once', { levels: 16, save: held(IDS.slice(0, 8)) }, {}, twiceAtOnce],
  ['stopped on the way', { levels: 16, save: held(IDS.slice(0, 3)) }, {}, stoppedOnTheWay],
  ['a title that lives', { levels: 16, save: held(IDS.slice(0, 3)) }, {}, lives],
  ['a title without motion', { levels: 16, save: held(IDS.slice(0, 3)) }, { reducedMotion: 'reduce' }, standsStill],
  ['in a hurry', { levels: 16, save: FAR }, {}, inAHurry],
  ['a game that goes on from the sea', { levels: 16, save: FAR }, {}, goesOnFromTheSea],
  ['a game that cannot go on', { levels: 16, save: NEWER }, {}, strandedOne],
  ['a land that comes late', { levels: 16, save: FAR, isLate: true }, {}, comesLate],
  ['lands that do not come', { levels: 16, save: FAR, isLate: true }, {}, neverComes],
  ['the first level alone', { levels: 16, waves: 1, isLate: true }, {}, firstAlone],
  ['a boss that is heard', { levels: 16, save: nearlyDown(), lacks: { kind: 'mother', times: 2 } }, {}, hearsOfIt],
  ['a land nobody knows', { levels: 16, save: NEWER, isLate: true }, {}, knownToNobody],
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
