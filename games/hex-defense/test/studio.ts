// Works in the Studio as a maker does, in Chromium and in WebKit: node test/studio.ts. A level is drawn from nothing,
// machines find its strength and play it, the script wins it, and it is written into a game that is a copy in a temporary
// folder. Then what one would lose: undoing, a draft over a new page, a file with faults, a file that someone else
// changed, a second page, a full storage. And how long a point takes from the pointer to the picture, on 200 cells and on
// the largest land there is.
// What needs no browser is in studio-bench, studio-draft, studio-shelf, studio-view and studio-work.test.ts.
// `pnpm conformance` runs this, on every pull request.
//
//   node test/studio.ts WebKit        in that one only
//   node test/studio.ts Chromium DIR  leaves pictures in a folder
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Frame, type Page, webkit } from '@playwright/test';
import { type Level, readLevel } from '../rules/level.ts';
import type { Place } from '../sketch/draw.ts';
import type { Studio } from '../studio/main.ts';
import { shelfAt } from '../tools/shelf.ts';
import { buildStudio, serveStudio } from '../tools/studio.ts';
import { spots } from './bot.ts';
import { expect, middleOf, named, type Spot } from './hands.ts';
import { complaintsOf } from './page.ts';

declare const studio: Studio;

/** Machines play hundreds of games; on a busy machine that takes its time. */
const GAMES_ARE_PLAYED = { timeout: 180_000 };
/** What the packet asks for from the pointer to the picture handed to the card, and how much a busy machine may add. */
const QUICK = [
  { land: 'level:tu-khong', limit: 200 },
  { land: 'level:nga-ba', limit: 200 },
  { land: 'start:thung-lung', limit: 1000 },
] as const;
const SLACK = 3;
/** The smallest the Studio is made for. */
const WINDOW = { width: 1280, height: 800 };

const where = (page: Page, place: Place): Promise<Spot> => page.evaluate((at) => studio.where(at), place);
const still = (page: Page) => expect.poll(() => page.evaluate(() => studio.isStill)).toBe(true);
const faults = (page: Page) => page.evaluate(() => studio.model.faults.map(({ code, path }) => path ?? code));
const sketch = (page: Page) => page.evaluate(() => studio.model.document.sketch);
const finished = (page: Page) => page.evaluate(() => studio.model.finished);

/** Goes with the pointer from cell to cell without letting go. */
async function drag(page: Page, places: readonly Place[]): Promise<void> {
  for (const [i, place] of places.entries()) {
    const { x, y } = await where(page, place);
    await page.mouse.move(x, y, { steps: i === 0 ? 1 : 6 });
    if (i === 0) await page.mouse.down();
  }
  await page.mouse.up();
}
async function press(page: Page, place: Place): Promise<void> {
  const { x, y } = await where(page, place);
  await page.mouse.click(x, y);
}
const tool = (page: Page, name: string) => page.locator(`[data-tool=${name}]`).click();
const radio = (page: Page, group: string, name: string) =>
  page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click();
const fill = (page: Page, path: string, value: number) =>
  page.locator(`input[data-path="${path}"]`).fill(String(value));
async function openFrom(page: Page, key: string): Promise<void> {
  if ((await page.locator('.levels[open]').count()) === 0) await page.locator('.levels summary').click();
  await page.locator(`[data-key="${key}"]`).click();
  await still(page);
}

async function openAnew(page: Page): Promise<void> {
  await page.reload();
  await page.waitForFunction(() => 'studio' in window && studio.isStill);
}

interface Setting {
  readonly page: Page;
  /** The folder of the game's levels, a copy. */
  readonly content: string;
  shoot(name: string): Promise<void>;
}

/** From nothing to a level in the game, without a line of code. */
async function fromNothing({ page, content, shoot }: Setting): Promise<void> {
  // It begins with a sea and says what is missing.
  await still(page);
  expect(await faults(page)).toEqual(['draft.land', 'draft.ways']);
  await expect(page.locator('.found')).toContainText('Còn 2 chỗ sai');
  await expect(named(page, 'Ghi vào game')).toBeDisabled();
  await expect(named(page, 'Chơi thử')).toBeDisabled();
  await shoot('empty');

  // The name is part of what is played and won, so it comes first.
  await page.locator('input[data-path=id]').fill('tu-khong');
  // Land around the keep at 15, 18, a hill in it, and a road from its edge.
  await radio(page, 'Cỡ cọ', '7');
  await drag(page, [
    [12, 10],
    [18, 10],
    [18, 14],
    [12, 14],
    [12, 18],
    [17, 18],
  ]);
  await radio(page, 'Độ cao', '1');
  await radio(page, 'Cỡ cọ', '3');
  await press(page, [19, 13]);
  await still(page);
  expect((await sketch(page)).land.join('').replaceAll(' ', '').length).toBeGreaterThan(100);
  await tool(page, 'ways');
  await expect(page.locator('.waits')).toContainText('đặt cửa');
  await press(page, [11, 8]);
  await still(page);
  expect(await faults(page)).toEqual([]);
  await press(page, [16, 12]);
  await still(page);
  expect((await sketch(page)).ways).toEqual([
    [
      [11, 8],
      [16, 12],
    ],
  ]);

  // One is dragged out to sea: it is said there, in words, and the last good land stays below.
  await drag(page, [
    [11, 8],
    [13, 5],
    [15, 4],
  ]);
  await still(page);
  expect(await faults(page)).toEqual(['point-at-sea']);
  const mark = page.locator('.wrong[data-code=point-at-sea]');
  await expect(mark).toContainText('biển');
  // Where it is said there, the list over the land does not say it again.
  await expect(page.locator('.found')).toHaveText(/^Còn 1 chỗ sai/);
  await expect(page.locator('.found .list > *')).toHaveCount(0);
  const [box, at] = [await mark.locator('b').boundingBox(), await where(page, [15, 4])];
  if (!box) throw new Error('no mark');
  expect(Math.hypot(middleOf(box).x - at.x, middleOf(box).y - at.y), 'the mark stands at the point').toBeLessThan(40);
  await expect(named(page, 'Chơi thử')).toBeDisabled();
  await shoot('fault');
  // The whole drag is one step.
  await page.keyboard.press('Control+z');
  await still(page);
  expect((await sketch(page)).ways[0]?.[0]).toEqual([11, 8]);
  expect(await faults(page)).toEqual([]);

  // Two short waves, so the script can win it before anybody loses patience.
  const more = page.getByRole('button', { name: /^Xoá Đợt 3$/ });
  while ((await more.count()) > 0) await more.click();
  await fill(page, 'play.waves.0.groups.0.count', 6);
  await fill(page, 'play.waves.1.groups.0.count', 500);
  await still(page);
  expect(await faults(page)).toEqual(['play.waves.1.groups.0.count']);
  await expect(page.locator('input[data-path="play.waves.1.groups.0.count"]')).toHaveAttribute('aria-invalid', 'true');
  await fill(page, 'play.waves.1.groups.0.count', 8);

  // The search finds the strength and lets every kind play at it.
  await page.getByRole('tab', { name: 'Máy chơi' }).click();
  await fill(page, 'draft.wish', 90);
  await still(page);
  const asked = performance.now();
  // While they play nobody else does: what they find may be another strength than the one that would be won.
  const during = await named(page, 'Dò độ khó').evaluate((button: HTMLElement) => {
    button.click();
    const play = [...document.querySelectorAll('button')].find((one) => one.textContent === 'Chơi thử');
    return [play?.disabled, play?.title];
  });
  expect(during).toEqual([true, expect.stringContaining('Máy đang chơi')]);
  await expect.poll(async () => (await finished(page)).isPlayed, GAMES_ARE_PLAYED).toBe(true);
  console.log(`  strength found and played by machines in ${((performance.now() - asked) / 1000).toFixed(1)} s`);
  const { wins, strength } = await page.evaluate(() => ({
    wins: studio.model.wins,
    strength: studio.model.document.play.strength,
  }));
  if (!wins) throw new Error('no wins');
  // Fifty games tell a share only so well; what the search aims at is 2 of 100 beside the wish.
  expect(Math.abs(wins.ordinary * 2 - 90)).toBeLessThanOrEqual(10);
  await expect(page.locator('.result')).toHaveCount(3);
  await expect(page.locator('input[data-path="play.strength"]')).toHaveValue(String(strength));
  await expect(named(page, 'Chơi thử')).toBeEnabled();
  await expect(named(page, 'Chơi thử')).toHaveAttribute('title', '');
  await shoot('played');
  await expect(named(page, 'Ghi vào game'), 'its maker has not won yet').toBeDisabled();

  const tried = performance.now();
  await win(page, () => shoot('won'));
  console.log(`  won in ${Math.round((performance.now() - tried) / 1000)} s`);
  expect(await finished(page)).toEqual({ isSound: true, isPlayed: true, isWon: true });
  await named(page, 'Ghi vào game').click();
  await expect(page.locator('.talk')).toContainText('Đã ghi content/levels/tu-khong.json');
  await expect(page.locator('.talk'), 'its strength is the one that was found').not.toContainText('không phải số');
  expect(JSON.parse(readFileSync(join(content, 'order.json'), 'utf8'))).toContain('tu-khong');
  const { level } = readLevel(JSON.parse(readFileSync(join(content, 'levels/tu-khong.json'), 'utf8')));
  expect(level?.strength).toBe(strength);
  expect(level?.waves).toHaveLength(2);
}

/** Plays the level in its frame as a person would: towers where the most road is in reach, and then the horn. */
async function win(page: Page, shoot: () => Promise<void>): Promise<void> {
  const level = await levelOf(page);
  await named(page, 'Chơi thử').click();
  const frame = await tryFrame(page);
  await frame.waitForFunction(() => 'playing' in window, undefined, { timeout: 20_000 });
  const inside = await page.locator('.trying iframe').boundingBox();
  if (!inside) throw new Error('no frame');
  const cellAt = (at: { q: number; r: number }) =>
    frame.evaluate(({ q, r }) => {
      const { playing } = window as unknown as { playing: { scene: Scene } };
      const board = document.querySelector('#board')?.getBoundingClientRect();
      // From the ground up: what is found there is the cell, and not the hill before it.
      const x = Math.sqrt(3) * (q + r / 2);
      for (let height = 0; height < 3; height += 0.1) {
        const at = playing.scene.onScreen(x, 1.5 * r, height);
        const found = playing.scene.pick(at.x, at.y, []);
        if (found?.q === q && found.r === r) return { x: at.x + (board?.left ?? 0), y: at.y + (board?.top ?? 0) };
      }
      return undefined;
    }, at);
  let built = 0;
  for (const spot of spots(level.map).slice(0, 12)) {
    const at = await cellAt(spot);
    if (!at) continue;
    await page.mouse.click(inside.x + at.x, inside.y + at.y);
    const arrow = frame.locator('#act-arrow');
    await arrow.waitFor({ state: 'visible', timeout: 5000 });
    if ((await arrow.getAttribute('aria-disabled')) === 'true' || (await arrow.isDisabled())) break;
    const button = await arrow.boundingBox();
    if (!button) break;
    const { x, y } = middleOf(button);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
    built += 1;
    if (built >= Math.floor(level.gold / 50)) break;
  }
  expect(built, 'towers').toBeGreaterThan(1);
  // Time goes slower where a picture takes long, as it does without a graphics card: so a small one.
  await page.setViewportSize({ width: 640, height: 480 });
  const speed = frame.getByRole('button', { name: /^Tốc độ/ });
  await speed.click();
  for (const wave of level.waves.keys()) {
    await frame.getByRole('button', { name: `Thổi tù và, bắt đầu đợt ${wave + 1}` }).click({ timeout: 60_000 });
  }
  await expect(page.locator('.trying header')).toContainText('Bạn đã thắng màn này.', { timeout: 60_000 });
  await shoot();
  await page.locator('.trying header').getByRole('button', { name: 'Đóng' }).click();
  await expect(page.locator('.trying')).toHaveCount(0);
  await page.setViewportSize(WINDOW);
}
interface Scene {
  onScreen(x: number, z: number, height: number): Spot;
  pick(x: number, y: number, towers: readonly never[]): { q: number; r: number } | undefined;
}
async function tryFrame(page: Page): Promise<Frame> {
  const frame = await (await page.locator('.trying iframe').elementHandle())?.contentFrame();
  if (!frame) throw new Error('no frame');
  return frame;
}
/** What the Studio exports, read as the game reads it. */
async function levelOf(page: Page): Promise<Level> {
  const { name, text } = await exported(page);
  expect(name).not.toContain('unfinished');
  const { level } = readLevel(JSON.parse(text));
  if (!level) throw new Error(`${name} is no level`);
  return level;
}
async function exported(page: Page): Promise<{ readonly name: string; readonly text: string }> {
  const [file] = await Promise.all([page.waitForEvent('download'), named(page, 'Xuất file').click()]);
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
}

/** Nothing one did is lost: not by a new page, not by a fault, and nobody else's work either. */
async function losesNothing({ page, content }: Setting): Promise<void> {
  await openFrom(page, 'start:dao-nho');
  expect(await faults(page)).toEqual([]);
  await tool(page, 'land');
  await radio(page, 'Độ cao', 'Biển');
  await radio(page, 'Cỡ cọ', '3');
  await press(page, [7, 11]);
  await still(page);
  const wrong = await faults(page);
  expect(wrong).toContain('point-at-sea');
  const cut = await page.evaluate(() => studio.model.document);

  // A file with faults goes out and comes back whole; the game takes it for no level.
  const { name, text } = await exported(page);
  expect(name).toBe('dao-nho.unfinished.json');
  expect(readLevel(JSON.parse(text)).faults).toEqual([{ code: 'not-a-level' }]);

  // The page is opened anew: the draft is there, with its fault and its last good land.
  await openAnew(page);
  expect(await page.evaluate(() => studio.model.document)).toEqual(cut);
  expect(await faults(page)).toEqual(wrong);

  await page.locator('.levels summary').click();
  page.once('dialog', (dialog) => void dialog.accept());
  await page
    .locator('.row', { has: page.locator('[aria-current]') })
    .getByRole('button', { name: 'Bỏ bản nháp' })
    .click();
  await still(page);
  await page
    .locator('.bar input[type=file]')
    .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect.poll(() => page.evaluate(() => studio.model.document.id)).toBe('dao-nho');
  await still(page);
  expect(await page.evaluate(() => studio.model.document)).toEqual(cut);
  expect(await faults(page)).toEqual(wrong);

  // A level of the game is opened, tried and won before; meanwhile someone else changes its file.
  await openFrom(page, 'level:tu-khong');
  expect(await finished(page)).toEqual({ isSound: true, isPlayed: true, isWon: true });
  await expect(page.locator('.levels .pick', { hasText: 'đang sửa' })).toHaveCount(0);
  // The first level is from before the Studio.
  await expect(page.locator('.levels [data-key="level:first"]')).toContainText('chưa thắng');
  await expect(page.locator('.levels [data-key="level:tu-khong"]')).not.toContainText('chưa thắng');
  // This page has not searched for its strength: that is said, and stops nobody.
  await named(page, 'Ghi vào game').click();
  await expect(page.locator('.talk')).toContainText('Đã ghi content/levels/tu-khong.json');
  await expect(page.locator('.talk')).toContainText('không phải số mà “Dò độ khó” tìm ra');
  const path = join(content, 'levels/tu-khong.json');
  writeFileSync(path, `${readFileSync(path, 'utf8')}\n`);
  await named(page, 'Ghi vào game').click();
  await expect(page.locator('.talk')).toContainText('đã bị ai đó đổi');
  // Any change voids what was tried, and undoing brings it back.
  await tool(page, 'ways');
  await page.getByRole('tab', { name: 'Máy chơi' }).click();
  await fill(page, 'play.strength', 77);
  await still(page);
  expect(await finished(page)).toEqual({ isSound: true, isPlayed: false, isWon: false });
  await page.keyboard.press('Control+z');
  await still(page);
  expect(await finished(page)).toEqual({ isSound: true, isPlayed: true, isWon: true });
  // Who comes back to a draft of a file that is another now hears it before working on.
  await fill(page, 'play.gold', 160);
  await openAnew(page);
  expect(await page.evaluate(() => studio.model.document.play.gold)).toBe(160);
  await expect(page.locator('.talk')).toContainText('đã bị ai đó đổi');
}

/** A second page, a draft of a newer Studio, a storage that is full: what the browser does then. What the bench makes of
 * it is in studio-bench.test.ts. */
async function othersInTheWay({ page, shoot }: Setting): Promise<void> {
  const key = (one: Page) => one.evaluate(() => studio.model.key);
  await openFrom(page, 'level:tu-khong');
  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.waitForFunction(() => 'studio' in window && studio.isStill);
  await expect(other.locator('.talk'), 'it was open last').toContainText('đang mở ở trang khác');
  const own = await key(other);
  expect(own).toMatch(/^new:/);
  await openFrom(other, 'level:tu-khong');
  await expect(other.locator('.talk')).toContainText('đang mở ở trang khác');
  expect(await key(other)).toBe(own);
  // Each comes back to its own, and finds it free: the browser takes the lock from the page that goes.
  for (let i = 0; i < 4; i++) {
    await openAnew(page);
    expect(await key(page)).toBe('level:tu-khong');
  }
  await other.close();

  // Another branch wrote a draft under rules that this build does not have.
  const draft = await page.evaluate(() => {
    const [, text] = Object.entries(localStorage).find(([name]) => name.startsWith('thu-thanh-studio/')) ?? [];
    const kept = JSON.parse(text ?? 'null');
    kept.file = { ...kept.file, id: 'cua-ban-moi', rules: 99 };
    localStorage.setItem('thu-thanh-studio/new:77', JSON.stringify(kept));
    return kept.file;
  });
  await openAnew(page);
  await page.locator('.levels summary').click();
  await expect(page.locator('.levels .why')).toContainText(
    'Bản nháp không đọc được ở đây. Màn này làm cho bản luật mới',
  );
  await shoot('unreadable');
  const [file] = await Promise.all([page.waitForEvent('download'), named(page, 'Lưu ra file').click()]);
  expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toEqual(draft);
  await page.locator('[data-key="new:77"]').click();
  await expect(page.locator('.talk')).toContainText('“cua-ban-moi” không mở được ở đây và vẫn được giữ nguyên');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('thu-thanh-studio/new:77') ?? '').file)).toEqual(
    draft,
  );

  // Nothing more goes into the storage: it says so, asks before the level is left, and gives it out as a file.
  await page.evaluate(() => {
    for (let size = 1_000_000, i = 0; size > 0; i++) {
      try {
        localStorage.setItem(`fill-${i}`, 'x'.repeat(size));
      } catch {
        size = Math.floor(size / 2);
      }
    }
  });
  const mayGo = () =>
    page.evaluate(() => {
      const leaving = new Event('beforeunload', { cancelable: true });
      dispatchEvent(leaving);
      return !leaving.defaultPrevented;
    });
  expect(await mayGo()).toBe(true);
  await fill(page, 'draft.seed', 123_456);
  // A few letters may still find room; a wave does not.
  await named(page, 'Đợt 1: Chép đợt này').click();
  await expect(page.locator('.talk')).toContainText('Trình duyệt không lưu được bản nháp');
  expect(await mayGo()).toBe(false);
  const no = page.waitForEvent('dialog').then((dialog) => dialog.dismiss());
  await openFrom(page, 'start:dao-nho');
  await no;
  expect(await page.evaluate(() => [studio.model.key, studio.model.document.sketch.seed])).toEqual([
    'level:tu-khong',
    123_456,
  ]);
  const yes = page.waitForEvent('dialog').then((dialog) => dialog.accept());
  const [saved] = await Promise.all([page.waitForEvent('download'), openFrom(page, 'start:dao-nho')]);
  await yes;
  expect(JSON.parse(readFileSync(await saved.path(), 'utf8')).draft.seed).toBe(123_456);
  expect(await key(page)).toMatch(/^new:/);
  await page.evaluate(() => {
    for (const name of Object.keys(localStorage)) if (name.startsWith('fill-')) localStorage.removeItem(name);
  });
}

/** Every tool once, by mouse and by keys, on a small island. */
async function everyTool({ page }: Setting): Promise<void> {
  await openFrom(page, 'start:dao-nho');
  const before = await sketch(page);
  const [way] = before.ways;
  const gate = way?.[0] as Place;
  const [column, row] = before.keep;
  const { keyboard } = page;

  // Cover beside the keep, by the number of its tool.
  await keyboard.press('3');
  await radio(page, 'Phủ', 'Đá');
  await radio(page, 'Cỡ cọ', '1');
  await press(page, [column + 1, row]);
  expect((await sketch(page)).cover?.[row]?.[column + 1]).toBe('o');

  // A press counts though a new land comes before the button is let go: one presses while the last change is drawn.
  await tool(page, 'rivers');
  await still(page);
  const pressed = await where(page, [1, 1]);
  await page.mouse.move(pressed.x, pressed.y);
  await page.mouse.down();
  const drawn = await page.evaluate(() => studio.model.took);
  await named(page, 'Gieo số khác').evaluate((button: HTMLElement) => button.click());
  await still(page);
  expect(await page.evaluate(() => studio.model.took), 'another land').not.toEqual(drawn);
  await page.mouse.up();
  expect(await page.evaluate(() => studio.model.pending)).toEqual({ kind: 'rivers', from: [1, 1] });

  // A river from sea to sea: two presses. They are wide apart, so first a step back.
  await tool(page, 'rivers');
  await named(page, 'Ra xa').click();
  const ends: Place[] = [
    [0, row - 4],
    [(before.land[0]?.length ?? 1) - 1, row - 4],
  ];
  await expect(page.locator('.waits')).toContainText('hai chỗ');
  for (const end of ends) await press(page, end);
  await still(page);
  expect((await sketch(page)).rivers).toEqual([ends]);
  await page.getByRole('button', { name: 'Xoá Sông 1' }).click();
  expect((await sketch(page)).rivers).toBeUndefined();

  // A second road from the same gate and a second gate, and both away again.
  await tool(page, 'ways');
  await named(page, 'Thêm đường từ cửa này').click();
  await expect(page.locator('.waits')).toContainText('điểm đầu tiên sau cửa');
  await press(page, [column - 1, row - 2]);
  expect((await sketch(page)).ways.map(([from]) => from)).toEqual([gate, gate]);
  await page.getByRole('button', { name: /^Xoá Đường 2/ }).click();
  await still(page);
  expect((await sketch(page)).ways).toEqual(before.ways);

  // A point goes by keys, and is taken away by one.
  const pin = page.getByRole('button', { name: 'Cửa 1', exact: true });
  await pin.focus();
  await keyboard.press('ArrowRight');
  await expect.poll(async () => (await sketch(page)).ways[0]?.[0]).toEqual([gate[0] + 1, gate[1]]);
  await expect(pin, 'it keeps the keyboard').toBeFocused();
  await keyboard.press('Delete');
  await expect.poll(async () => (await sketch(page)).ways[0]?.[0]).not.toEqual([gate[0] + 1, gate[1]]);
  await keyboard.press('Control+z');
  await keyboard.press('Control+z');
  await still(page);
  expect((await sketch(page)).ways).toEqual(before.ways);
  await keyboard.press('Control+Shift+z');
  expect((await sketch(page)).ways[0]?.[0]).toEqual([gate[0] + 1, gate[1]]);
  await keyboard.press('Control+z');

  // One goes nearer about the pointer, and with the space bar over the land, whatever is in the hand.
  await tool(page, 'land');
  const at = await where(page, before.keep);
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, -300);
  const cell = async () => (await where(page, [column + 1, row])).x - (await where(page, before.keep)).x;
  const wide = await cell();
  await page.mouse.wheel(0, -300);
  await expect.poll(cell).toBeGreaterThan(wide * 1.2);
  const near = await where(page, before.keep);
  await keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y - 40, { steps: 4 });
  await page.mouse.up();
  await keyboard.up('Space');
  await expect.poll(async () => (await where(page, before.keep)).x - near.x).toBeGreaterThan(40);
  expect((await sketch(page)).land, 'nothing was painted').toEqual(before.land);

  // Waves: one is copied, moved and taken away; a group more, from the gate there is.
  await page.getByRole('tab', { name: 'Đợt quái' }).click();
  const waves = () => page.evaluate(() => studio.model.document.play.waves);
  const old = await waves();
  await named(page, 'Đợt 1: Chép đợt này').click();
  await named(page, 'Đợt 2: Đưa ra sau').click();
  expect((await waves()).slice(0, 3)).toEqual([old[0], old[1], old[0]]);
  await named(page, /^Xoá Đợt 3$/).click();
  expect(await waves()).toEqual(old);
  await named(page, 'Thêm nhóm').first().click();
  expect((await waves())[0]?.groups).toHaveLength((old[0]?.groups.length ?? 0) + 1);

  // The picture is that of the season and the hour, and only the season is the level's.
  await radio(page, 'Mùa', 'Tuyết');
  await still(page);
  await radio(page, 'Cảnh', 'Đêm');
  expect(await page.evaluate(() => [studio.model.document.play.look.season, studio.model.hour])).toEqual([
    'snow',
    'night',
  ]);
  await expect(page.locator('.talk')).not.toContainText('lỗi');
}

/** What is written can be read, on a usual screen and on the smallest. */
async function canBeRead({ page, shoot }: Setting): Promise<void> {
  await openFrom(page, 'level:first');
  await page.getByRole('tab', { name: 'Đợt quái' }).click();
  for (const size of [{ width: 1440, height: 900 }, WINDOW]) {
    await page.setViewportSize(size);
    // No word of a choice runs under its arrow, which begins 17 points from the right.
    const narrow = await page.evaluate(() => {
      const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      return [...document.querySelectorAll('select')].flatMap((select) => {
        if (select.clientWidth === 0) return [];
        const { font, paddingLeft } = getComputedStyle(select);
        pen.font = font;
        const word = select.selectedOptions[0]?.textContent ?? '';
        const room = select.clientWidth - Number.parseFloat(paddingLeft) - 17;
        return pen.measureText(word).width > room ? [`${word}: ${Math.round(room)}`] : [];
      });
    });
    expect(narrow, `${size.width} wide`).toEqual([]);
    // What scrolls at the right ends below the tabs.
    const last = page.locator('.waves > *').last();
    await last.scrollIntoViewIfNeeded();
    const edges = await page.evaluate(() => {
      const box = (selector: string) => (document.querySelector(selector) as HTMLElement).getBoundingClientRect();
      const [tabs, below, first] = [box('.tabs'), box('.below'), box('.waves > *')];
      return { gap: below.top - tabs.bottom, isScrolled: first.top < tabs.top, top: tabs.top - box('.right').top };
    });
    expect(edges.isScrolled, 'there is more than fits').toBe(true);
    expect(edges.gap).toBeGreaterThanOrEqual(0);
    expect(edges.top, 'the tabs stay').toBeLessThan(10);
    await shoot(`scrolled-${size.width}`);
  }
}

/** A point is dragged over a land; every new picture says how long it took since the pointer moved. */
async function isQuick({ page }: Setting, engine: string): Promise<void> {
  for (const { land, limit } of QUICK) {
    await openFrom(page, land);
    await tool(page, 'ways');
    await still(page);
    const cells = await page.evaluate(() => studio.model.document.sketch.land.join('').replaceAll(' ', '').length);
    // The first point after the gate.
    const [column, row] = await page.evaluate(() => studio.model.document.sketch.ways[0]?.[1] ?? [0, 0]);
    const start = await where(page, [column, row]);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    const times: { handed: number; full: number }[] = [];
    for (const [right, down] of [
      [1, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [0, 1],
      [0, 0],
      [1, 0],
      [0, 0],
    ] as const) {
      const before = await page.evaluate(() => studio.model.took);
      const { x, y } = await where(page, [column + right, row + down]);
      await page.mouse.move(x, y);
      await still(page);
      const took = await page.evaluate(() => studio.model.took);
      if (took && took.handed !== before?.handed) times.push(took);
    }
    await page.mouse.up();
    await still(page);
    const middle = (what: 'handed' | 'full') =>
      Math.round(times.map((one) => one[what]).sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? Number.NaN);
    console.log(
      `${engine}, ${land}: ${cells} cells, ${times.length} pictures, handed to the card after ${middle('handed')} ms, ` +
        `drawn after ${middle('full')} ms`,
    );
    expect(times.length, 'the land follows the point').toBeGreaterThan(3);
    expect(middle('handed')).toBeLessThan(limit * SLACK);
  }
}

const [only = '', pictures] = process.argv.slice(2);
const built = await buildStudio();
for (const { name, engine } of [
  { name: 'Chromium', engine: chromium },
  { name: 'WebKit', engine: webkit },
]) {
  if (!name.includes(only)) continue;
  const content = mkdtempSync(join(tmpdir(), 'thu-thanh-studio-content-'));
  cpSync(fileURLToPath(new URL('../content/', import.meta.url)), content, { recursive: true });
  const { address, close } = await serveStudio(built, shelfAt(content), 0);
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ viewport: WINDOW, acceptDownloads: true });
    const page = await context.newPage();
    const complaints = complaintsOf(page);
    await page.goto(address);
    await page.waitForFunction(() => 'studio' in window);
    const setting: Setting = {
      page,
      content,
      shoot: async (what) => {
        if (pictures) await page.screenshot({ path: join(pictures, `${what}.png`) });
      },
    };
    const steps = {
      'from nothing into the game': fromNothing,
      'nothing is lost': losesNothing,
      'others are in the way': othersInTheWay,
      'every tool': everyTool,
      'it can be read': canBeRead,
      'a point is followed': (one: Setting) => isQuick(one, name),
    };
    for (const [what, step] of Object.entries(steps)) {
      const began = performance.now();
      await step(setting);
      console.log(`${name}, ${what}: as it should, ${Math.round((performance.now() - began) / 1000)} s`);
    }
    // The browser itself writes down the one answer that is a refusal, on purpose.
    expect(
      complaints.filter((text) => !/\b409\b/.test(text)),
      'the page complains',
    ).toEqual([]);
  } catch (error) {
    console.error(`${name}: ${error instanceof Error ? error.stack : error}`);
    if (pictures)
      await browser
        .contexts()[0]
        ?.pages()[0]
        ?.screenshot({ path: join(pictures, `failed-${name}.png`) });
    process.exitCode = 1;
  } finally {
    await browser.close();
    await close();
    rmSync(content, { recursive: true, force: true });
  }
}
