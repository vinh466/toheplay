// A game that holds the whole screen (ADR-0018; packet whole-screen): hello's second build, which answers "back", and the
// fixture `quiet`, which does not until a test says so. Chromium and WebKit; a phone's own button is tried by hand.
import type { Page } from '@playwright/test';
import { BACK_TIMEOUT_MS } from '@toheplay/contract';
import { deviceProfile, deviceRecord, expect, join, test, url } from './support.ts';

interface Quiet {
  readonly inits: unknown[];
  save(data: unknown): Promise<unknown>;
  leave(): void;
  answer(stay: boolean): void;
}

const game = (page: Page) => page.frameLocator('iframe.game-frame');
const hubBar = (page: Page) => page.locator('header.bar');
/** The document of the quiet game. */
async function quiet(page: Page) {
  const frame = await (await page.waitForSelector('iframe.game-frame')).contentFrame();
  if (!frame) throw new Error('the game frame has no content');
  return frame;
}
const answer = async (page: Page, stay: boolean) =>
  (await quiet(page)).evaluate((value) => (window as unknown as { fixture: Quiet }).fixture.answer(value), stay);

/** Opens a game, from the shelf or by its own address, and waits until it holds the screen. */
async function open(page: Page, id: string, title: string, from: 'shelf' | 'address') {
  if (from === 'shelf') {
    await page.goto(url(''));
    await page.getByRole('link', { name: `Play ${title}` }).click();
  } else await page.goto(url(id));
  await expect(page.locator('iframe.game-frame')).toBeVisible();
  // The bar is away while it opens too: once it is ready, the hub keeps its spare entry for "back" (src/host/back.ts).
  await expect.poll(() => page.evaluate(() => history.state?.toheSpare)).toBe(true);
  await expect(hubBar(page)).toHaveCount(0);
}

interface TestHook {
  record(gameId: string): Promise<{ version: number } | undefined>;
  replaceRecord(gameId: string, data: unknown): Promise<void>;
}
const version = (page: Page) =>
  page.evaluate(
    async () => (await (window as unknown as { __toheTest: TestHook }).__toheTest.record('hello-whole'))?.version,
  );

const back = (page: Page) => page.evaluate(() => history.back());

test.beforeEach(async ({ page, backend }) => {
  await join(page, backend);
});

test('fills the window once it is ready, at every size; a game with the bar starts below it', async ({ page }) => {
  await open(page, 'hello-whole', 'The whole screen', 'address');
  for (const [width, height] of [
    [360, 640],
    [640, 1186],
    [844, 390],
    [1280, 760],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.locator('iframe.game-frame').boundingBox()).toEqual({ x: 0, y: 0, width, height });
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  }
  await page.goto(url('hello'));
  await expect(game(page).locator('#tap')).toBeEnabled();
  const bar = await hubBar(page).boundingBox();
  expect(await page.locator('iframe.game-frame').boundingBox()).toEqual({
    x: 0,
    y: bar?.height,
    width: 1280,
    height: 760 - (bar?.height ?? 0),
  });
});

test('leaving right after a save stores it first, and the way back from the shelf is not the game', async ({
  page,
}) => {
  await open(page, 'quiet', 'Fixture: quiet', 'shelf');
  await (await quiet(page)).evaluate(() => {
    const { fixture } = window as unknown as { fixture: Quiet };
    void fixture.save({ step: 7 });
    fixture.leave();
  });
  await expect(page).toHaveURL(url(''));
  const profile = await deviceProfile(page);
  expect(await deviceRecord(page, profile?.id ?? '', 'quiet')).toMatchObject({ data: { step: 7 }, version: 1 });
  await page.goBack();
  await expect(page).toHaveURL(url(''));
  await expect(page.locator('iframe.game-frame')).toHaveCount(0);
});

for (const from of ['shelf', 'address'] as const) {
  test(`"back" stays when the game used it, and leaves when it did not: opened from the ${from}`, async ({ page }) => {
    await open(page, 'hello-whole', 'The whole screen', from);
    const menu = game(page).locator('#menu');
    // The menu opens, closes by hand, and opens again: every "back" is heard.
    for (let i = 0; i < 2; i++) {
      await back(page);
      await expect(menu).toBeVisible();
      await expect(page).toHaveURL(url('hello-whole'));
      if (i === 0) await game(page).locator('#close').click();
    }
    await expect(hubBar(page)).toHaveCount(0);
    await back(page);
    await expect(page).toHaveURL(url(''));
    await expect(page.locator('iframe.game-frame')).toHaveCount(0);
  });

  test(`two times "back" in a row never lead past the shelf: opened from the ${from}`, async ({ page }) => {
    await open(page, 'hello-whole', 'The whole screen', from);
    await page.evaluate(async () => {
      history.back();
      await new Promise((wake) => setTimeout(wake, 60));
      history.back();
    });
    await page.waitForTimeout(500);
    expect([url(''), url('hello-whole')]).toContain(page.url());
  });
}

test('a game that does not answer gets the hub\'s bar over it, and the next "back" leaves', async ({ page }) => {
  await open(page, 'quiet', 'Fixture: quiet', 'address');
  const after = await page.evaluate(async () => {
    const start = performance.now();
    history.back();
    while (!document.querySelector('.bar-over')) await new Promise((wake) => requestAnimationFrame(wake));
    return performance.now() - start;
  });
  test.info().annotations.push({ type: 'the bar came after', description: `${Math.round(after)} ms` });
  expect(after).toBeGreaterThanOrEqual(BACK_TIMEOUT_MS);
  // The packet asks for 1.2 s on a quiet machine; the timer itself is tested to the millisecond in controller.test.ts.
  expect(after).toBeLessThan(BACK_TIMEOUT_MS * 2);
  await expect(page.getByRole('alert')).toHaveText('The game does not answer.');
  await expect(page.getByRole('link', { name: 'Games', exact: true })).toBeFocused();
  // The game keeps its size under the bar.
  const size = page.viewportSize();
  expect(await page.locator('iframe.game-frame').boundingBox()).toEqual({ x: 0, y: 0, ...size });

  // It answers late: the bar goes. Silent again, the bar is back, and so is the way out.
  await answer(page, true);
  await expect(hubBar(page)).toHaveCount(0);
  await back(page);
  await expect(hubBar(page)).toBeVisible();
  await back(page);
  await expect(page).toHaveURL(url(''));
});

test("the hub's bar over a silent game leads to the shelf too, with no game behind it", async ({ page }) => {
  await open(page, 'quiet', 'Fixture: quiet', 'shelf');
  await back(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await expect(page).toHaveURL(url(''));
  await page.goBack();
  await expect(page).toHaveURL(url(''));
  await expect(page.locator('iframe.game-frame')).toHaveCount(0);
});

// The game's own entry in the history remembers the frame it had; going back to it must not touch the new one.
for (const how of ['restarted on a newer save', 'loaded again'] as const) {
  test(`"back" is the game's in a game that was ${how}`, async ({ page }) => {
    await open(page, 'hello-whole', 'The whole screen', 'shelf');
    const tap = game(page).locator('#tap');
    await tap.click();
    // The tap is kept on the device; before that a page loaded again would not know of it.
    await expect.poll(() => version(page)).toBe(1);
    if (how === 'loaded again') await page.reload();
    else {
      await page.evaluate(() =>
        (window as unknown as { __toheTest: TestHook }).__toheTest.replaceRecord('hello-whole', {
          target: 20,
          taps: 9,
        }),
      );
    }
    await expect(tap).toHaveText(how === 'loaded again' ? '1' : '9');
    await expect(hubBar(page)).toHaveCount(0);
    await back(page);
    await expect(game(page).locator('#menu')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText('The game has stopped.')).toHaveCount(0);
    await expect(game(page).locator('#menu')).toBeVisible();
    await back(page);
    await expect(page).toHaveURL(url(''));
  });
}

test('the sound switched inside the game holds at the hub, for the next game too', async ({ page }) => {
  await open(page, 'hello-whole', 'The whole screen', 'address');
  await game(page).locator('#break').click();
  await game(page).locator('#sound').click();
  await expect(game(page).locator('#sound')).toHaveText('Sound on');
  await game(page).locator('#leave').click();
  await expect(page).toHaveURL(url(''));
  await page.goto(url('hello'));
  await expect(page.getByRole('button', { name: 'Sound on' })).toBeVisible();
});

test('the game hears what the notch takes, and again when the phone is turned', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can be given a notch');
  const cdp = await page.context().newCDPSession(page);
  const notch = (insets: { top: number; right: number; bottom: number; left: number }) =>
    cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await notch({ top: 47, right: 0, bottom: 34, left: 0 });
  await open(page, 'hello-whole', 'The whole screen', 'address');
  const padding = () =>
    game(page)
      .locator('body')
      .evaluate((body) => getComputedStyle(body).padding);
  expect(await padding()).toBe('47px 0px 34px');
  await notch({ top: 0, right: 0, bottom: 21, left: 47 });
  await expect.poll(padding).toBe('0px 0px 21px 47px');
  // Turned right over: the sum is the same, the sides are not.
  await notch({ top: 0, right: 47, bottom: 21, left: 0 });
  await expect.poll(padding).toBe('0px 47px 21px 0px');
});
