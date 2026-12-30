// The HUD in a real browser, run by looking.ts: the pause and the settings, by finger and by keys; that it rests while
// nothing changes; and that the game goes on when its layer is lost. Where things stand is in hud.test.ts.
import type { Page } from '@playwright/test';
import places from '../client/sound/effects.json' with { type: 'json' };
import { hexKey } from '../rules/hex.ts';
import type { Trying } from '../tools/trying.ts';
import { spots } from './bot.ts';
import { colours, expect, FIRST, type Hand, horn, named, pressTwice, towers, where } from './hands.ts';

declare const trying: Trying;

interface Kept {
  readonly game: { readonly step: number; readonly wave: number };
  readonly settings: { readonly all: Record<string, string>; readonly maps: Record<string, Record<string, string>> };
}
const kept = (page: Page) => page.evaluate(() => trying.kept) as Promise<unknown> as Promise<Kept>;
const holder = (page: Page) => page.evaluate(() => document.activeElement?.id);
const back = (page: Page) => page.evaluate(() => trying.back());
async function middleOf(page: Page, id: string) {
  const box = await page.locator(`#${id}`).boundingBox();
  if (!box) throw new Error(`no ${id}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Time stands while something is open, and while one looks at the land; and nothing that was built is lost by one touch. */
export async function restsAndGoesOn(page: Page, hand: Hand): Promise<void> {
  const press = async (id: string) => hand.tap(page, await middleOf(page, id));
  const [first, second] = spots(FIRST);
  if (!first || !second) throw new Error('no cells');
  await hand.tap(page, await where(page, first));
  await named(page, /^Cung/).click();
  await expect.poll(() => towers(page)).toEqual([hexKey(first)]);
  await press('wave');
  await expect(page.getByText('Đợt 1 đang tới.')).toHaveCount(1);

  await press('pause');
  await expect(page.getByRole('dialog', { name: /^Tạm dừng/ })).toBeVisible();
  await expect(named(page, 'Tiếp tục')).toBeVisible();
  // It is kept every three seconds of a wave, and not at all while time stands.
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => trying.kept);
  await page.waitForTimeout(3300);
  expect(await page.evaluate(() => trying.kept), 'time stands').toEqual(before);
  expect(await page.evaluate(() => (document.querySelector('.board') as HTMLElement).inert), 'the land').toBe(true);

  // Beside it: the land, still at rest, where one may build.
  await hand.tap(page, { x: 20, y: 300 });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[role=status]')).toHaveText(/^Đang tạm dừng/);
  await hand.tap(page, await where(page, second));
  await named(page, /^Cung/).click();
  await expect.poll(() => towers(page)).toEqual([hexKey(first), hexKey(second)]);

  // The phone's own way back: from a cell to the land, from there to the pause, from the settings to the pause, and from there out.
  await hand.tap(page, await where(page, second));
  await expect(named(page, /^Bán/)).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(named(page, /^Bán/)).toBeHidden();
  expect(await back(page)).toBe(true);
  await press('settings');
  await expect(named(page, /^Tông màu/)).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(named(page, 'Rời game')).toBeVisible();
  expect(await back(page), 'the player goes').toBe(false);

  await press('sound');
  await expect(named(page, 'Tiếng: bật')).toBeVisible();
  expect(await page.evaluate(() => trying.muted)).toBe(false);
  await press('leave');
  await expect.poll(() => page.evaluate(() => trying.left)).toBe(1);

  await pressTwice(page, 'again');
  await expect(named(page, 'Bỏ ván này?')).toBeVisible();
  expect(await towers(page), 'neither one touch nor two at once lose anything').toHaveLength(2);
  await page.waitForTimeout(600);
  await press('again');
  await expect.poll(() => towers(page)).toEqual([]);
  await expect(named(page, horn(1))).toBeVisible();
}

/** The settings, by keys and by finger: there at once, kept, and each map may have its own. */
export async function takesSettings(page: Page, hand: Hand): Promise<void> {
  /** The list has a second page where the glass is low or its rows are large: its last row turns to it. */
  const press = async (id: string) => {
    if ((await page.locator(`#${id}`).count()) === 0) await hand.tap(page, await middleOf(page, 'more-row'));
    await hand.tap(page, await middleOf(page, id));
  };
  /** A place of the plate with the counts where no word is. */
  const plate = async () => {
    const box = await page.locator('#counts').boundingBox();
    if (!box) throw new Error('no counts');
    const [colour] = await colours(page, [{ x: box.x + box.width - 9, y: box.y + box.height / 2 }]);
    return Math.max(...(colour ?? []));
  };
  await expect.poll(plate, 'milk is light').toBeGreaterThan(220);
  await page.locator('#pause').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => holder(page)).toBe('on');
  await page.locator('#settings').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => holder(page)).toBe('back');
  await page.locator('#set-palette').focus();
  await page.keyboard.press('Enter');
  await expect(named(page, /^Tông màu: Kính đêm/)).toBeFocused();
  expect((await kept(page)).settings.all).toEqual({ palette: 'night' });

  await press('scope');
  // A tile, for rows share the height there is.
  const small = await page.locator('#back').boundingBox();
  await press('set-size');
  await expect(named(page, /^Cỡ nút và chữ: Lớn\. Chỉ cho map này/)).toBeVisible();
  const large = await page.locator('#back').boundingBox();
  expect(large?.height, 'it is larger at once').toBeGreaterThan((small?.height ?? 0) * 1.05);
  expect((await kept(page)).settings.maps).toEqual({ first: { [`size.${await device(page)}`]: 'large' } });
  await press('reset');
  await expect(named(page, /^Tông màu: Sữa/)).toBeVisible();
  expect((await kept(page)).settings).toEqual({ all: {}, maps: {} });
  await press('set-palette');

  // Also when the keys are on nothing, as after a click between two rows.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Escape');
  await expect(named(page, 'Rời game')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(plate, 'night is dark').toBeLessThan(120);
}
const device = (page: Page) => page.evaluate(() => (matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'));

/** Music is there for who asks for it: with the hub's sound, at rest with the game, as loud as the setting says. */
export async function playsMusic(page: Page, hand: Hand): Promise<void> {
  const press = async (id: string) => hand.tap(page, await middleOf(page, id));
  await page.evaluate(() => {
    const { start, stop } = AudioBufferSourceNode.prototype;
    const heard: Heard = { loops: [], ended: 0 };
    Object.assign(window, { heard });
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) heard.loops.push(this);
      return start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (this.loop) heard.ended += 1;
      return stop.apply(this, args);
    };
  });
  const heard = () =>
    page.evaluate(() => {
      const { loops, ended } = (window as unknown as { heard: Heard }).heard;
      return { begun: loops.length, ended, state: loops.at(-1)?.context.state };
    });
  /** To the next value, also where the row stands behind the one that turns to the others. */
  const turnTo = async (value: string) => {
    await named(page, /^Nhạc/).evaluate((row: HTMLElement) => row.click());
    await expect(named(page, new RegExp(`^Nhạc: ${value}`))).toHaveCount(1);
  };
  const none = { begun: 0, ended: 0, state: undefined };
  await press('pause');
  await press('sound');
  await expect(named(page, 'Tiếng: bật')).toBeVisible();
  await press('settings');
  await expect(named(page, /^Nhạc: Tắt/)).toHaveCount(1);
  expect(await heard(), 'none until it is asked for').toEqual(none);
  await press('back');
  await press('sound');
  await expect(named(page, 'Tiếng: tắt')).toBeVisible();
  await press('settings');
  await turnTo('Nhỏ');
  await turnTo('Vừa');
  await press('back');
  expect(await heard(), 'silent, as the hub says').toEqual(none);
  await press('sound');
  await expect(named(page, 'Tiếng: bật')).toBeVisible();
  await expect.poll(heard, 'it begins, without another touch').toEqual({ begun: 1, ended: 0, state: 'running' });
  await page.evaluate(() => trying.pause());
  await expect.poll(async () => (await heard()).state, 'it rests with the game').toBe('suspended');
  await page.evaluate(() => trying.resume());
  await expect.poll(async () => (await heard()).state, 'and goes on').toBe('running');
  await page.evaluate(() => {
    trying.pause();
    trying.resume();
  });
  await page.waitForTimeout(500);
  expect((await heard()).state, 'also when it rested for no time').toBe('running');

  await press('settings');
  await turnTo('Lớn');
  await turnTo('Tắt');
  expect(await heard()).toMatchObject({ begun: 1, ended: 1 });
}
interface Heard {
  readonly loops: AudioBufferSourceNode[];
  ended: number;
}

/** A device that draws slowly gets the simple picture after a wave, is told so, and can have the fine one back. */
export async function suitsSlowOnes(page: Page, hand: Hand): Promise<void> {
  const press = async (id: string) => hand.tap(page, await middleOf(page, id));
  // No more than twenty pictures a second, however fast the machine is.
  await page.evaluate(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => setTimeout(() => ask(draw), 50) as unknown as number;
  });
  await press('speed');
  await press('speed');
  await press('wave');
  await expect(page.locator('[role=status]')).toHaveText(/^Qua đợt 1\. Hình chuyển sang nhẹ/, { timeout: 60_000 });
  await press('pause');
  await press('settings');
  const row = named(page, /^Hình: Nhẹ\. Đợt vừa rồi: \d+ hình mỗi giây/);
  await expect(row).toHaveCount(1);
  expect((await kept(page)).settings.all, 'not kept').toEqual({});
  await row.evaluate((button: HTMLElement) => button.click());
  await expect(named(page, /^Hình: Đẹp/)).toHaveCount(1);
}

/** Where each sound begins in the one file. */
const PLACES = Object.entries(places).flatMap(([name, takes]) => takes.map(([from = -1]) => ({ name, from })));

/** What the player does is heard, and so is what comes of it, while the hub's sound is on and the game goes on. */
export async function answersInSound(page: Page, hand: Hand): Promise<void> {
  const press = async (id: string) => hand.tap(page, await middleOf(page, id));
  await page.evaluate((places) => {
    const played: string[] = [];
    Object.assign(window, { played, decoded: 0 });
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const name = places.find(({ from }) => Math.abs(from - (args[1] ?? -1)) < 0.001)?.name;
      if (name) played.push(name);
      return start.apply(this, args);
    };
    const { decodeAudioData } = BaseAudioContext.prototype;
    BaseAudioContext.prototype.decodeAudioData = async function (data) {
      const clip = await decodeAudioData.call(this, data);
      Object.assign(window, { decoded: 1 });
      return clip;
    };
  }, PLACES);
  const heard = () => page.evaluate(() => (window as unknown as { played: string[] }).played);
  await press('pause');
  await press('sound');
  await expect(named(page, 'Tiếng: bật')).toBeVisible();
  // Whoever is there before the file hears nothing yet.
  await expect.poll(() => page.evaluate(() => (window as unknown as { decoded: number }).decoded)).toBe(1);
  await press('on');

  const cells = spots(FIRST).slice(0, 3);
  for (const [i, cell] of cells.entries()) {
    await hand.tap(page, await where(page, cell));
    if (i === 2) break;
    await named(page, /^Cung/).click();
    await expect.poll(async () => (await heard()).slice(-2), `tower ${i + 1}`).toEqual(['tile', 'build']);
  }
  // What is left of the gold is not enough for a cannon.
  await expect(named(page, /^Pháo/)).toBeVisible();
  await pressTwice(page, 'act-cannon');
  await expect.poll(async () => (await heard()).at(-1), 'it is too dear').toBe('refused');
  await press('wave');
  await expect
    .poll(heard, 'the call, a shot and where it lands')
    .toEqual(expect.arrayContaining(['wave', 'shot-arrow', 'lands-arrow']));
  await page.evaluate(() => trying.pause());
  const before = (await heard()).length;
  await page.waitForTimeout(500);
  expect((await heard()).length, 'nothing while the hub has it stand still').toBe(before);
  await page.evaluate(() => trying.resume());
  await press('pause');
  await expect.poll(async () => (await heard()).at(-1), 'a button of the HUD').toBe('press');
}

/** It is drawn when something in it changes, and not for every picture of the land. */
export async function isDrawnWhenItChanges(page: Page, hand: Hand): Promise<void> {
  const drawn = () => page.evaluate(() => trying.hudDrawn);
  const rested = async () => {
    const before = await drawn();
    await page.waitForTimeout(400);
    return (await drawn()) - before;
  };
  await expect.poll(rested, 'before a wave').toBe(0);
  const before = await drawn();
  await hand.tap(page, await middleOf(page, 'speed'));
  await expect(named(page, 'Tốc độ 2×')).toBeVisible();
  // Down, held for a moment and back: a quick touch is seen too.
  await expect.poll(async () => (await drawn()) - before).toBeGreaterThan(3);

  await named(page, horn(1)).click();
  // What was there before the wave fades first, which takes longer where pictures come slowly.
  await expect.poll(rested, 'in a wave it comes to rest').toBe(0);
  const { hud, land } = await page.evaluate(async () => {
    const { scene } = trying;
    const { draw } = scene;
    let land = 0;
    scene.draw = (...all) => {
      land += 1;
      draw(...all);
    };
    const from = trying.hudDrawn;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    scene.draw = draw;
    return { hud: trying.hudDrawn - from, land };
  });
  expect(land, 'the land goes on').toBeGreaterThan(2);
  expect(hud, 'nobody has fallen and nobody has come through').toBe(0);
}

/** A phone may take a layer's memory away. Then the real buttons show themselves, until it comes back. */
export async function losesItsLayer(page: Page, hand: Hand): Promise<void> {
  const hud = page.locator('.hud');
  await expect(hud).not.toHaveClass(/plain/);
  const lost = await page.locator('.layer').evaluateHandle((it) => {
    const card = (it as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context');
    card?.loseContext();
    return card;
  });
  await expect(hud).toHaveClass(/plain/);
  await expect(page.locator('#pause')).toHaveCSS('font-size', '12px');
  await hand.tap(page, await middleOf(page, 'pause'));
  await expect(named(page, 'Tiếp tục')).toBeVisible();
  await hand.tap(page, await middleOf(page, 'on'));
  await expect(named(page, horn(1))).toBeVisible();
  const before = await page.evaluate(() => trying.hudDrawn);
  await lost.evaluate((card) => card?.restoreContext());
  await expect(hud).not.toHaveClass(/plain/);
  await expect.poll(() => page.evaluate(() => trying.hudDrawn)).toBeGreaterThan(before);
  const box = await page.locator('#counts').boundingBox();
  if (!box) throw new Error('no counts');
  await expect
    .poll(async () => (await colours(page, [{ x: box.x + box.width - 9, y: box.y + box.height / 2 }]))[0]?.[2])
    .toBeGreaterThan(220);
}
