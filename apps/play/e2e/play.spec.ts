// The whole Play hub in a browser (packet K5a, "Done when"): games/hello and the fixture games, each on its own
// origin, the real IndexedDB through the app's Dexie, and the test hook of the E2E build. Each test first lets a new
// player in (K5b: no game starts before the device holds its profile on the server).
import { readFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import type { Frame, Page } from '@playwright/test';
import { HANDSHAKE_TIMEOUT_MS } from '@toheplay/contract';
import { e2eOrigins } from './harness.ts';
import { appRoot } from './stack.ts';
import { expect, join, test } from './support.ts';

const helloVersion = (
  JSON.parse(readFileSync(joinPath(appRoot, '../../games/hello/game.json'), 'utf8')) as { version: string }
).version;

/** Runs in every document: records what arrives on a port the document was transferred (the session's messages). */
function recordPorts(): void {
  const log: { type: unknown; requestId: unknown; ok: unknown }[] = [];
  Object.defineProperty(globalThis, '__portLog', { value: log });
  addEventListener('message', (event) => {
    for (const port of event.ports) {
      port.addEventListener('message', (message) => {
        const data = message.data as { type?: unknown; requestId?: unknown; ok?: unknown } | null;
        log.push({ type: data?.type, requestId: data?.requestId, ok: data?.ok });
      });
    }
  });
}

interface FixtureState {
  inits: { save: unknown }[];
  received: { via: string; type: unknown }[];
  saved: { requestId: string; ok: boolean; error?: string }[];
  save(data: unknown): Promise<{ ok: boolean; error?: string }>;
}

interface TestHook {
  record(
    gameId: string,
  ): Promise<{ data: unknown; version: number; unpushed: number; base: number | null } | undefined>;
  setAside(gameId: string): Promise<{ data: unknown; reason: string }[]>;
  replaceRecord(gameId: string, data: unknown): Promise<void>;
}

const url = (path: string) => `${e2eOrigins().play}/play/${path}`;
const gameOrigin = (id: string) => e2eOrigins().games[id] as string;
const record = (page: Page, gameId: string) =>
  page.evaluate((id) => (window as unknown as { __toheTest: TestHook }).__toheTest.record(id), gameId);
const setAside = (page: Page, gameId: string) =>
  page.evaluate((id) => (window as unknown as { __toheTest: TestHook }).__toheTest.setAside(id), gameId);

/** The game's live frame: the newest attached frame on the game's origin. */
async function gameFrame(page: Page, id: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(() => {
      found = page
        .frames()
        .filter((f) => !f.isDetached() && f.url().startsWith(`${gameOrigin(id)}/`) && !f.url().includes('forge'))
        .at(-1);
      return Boolean(found);
    })
    .toBe(true);
  return found as Frame;
}

/** Reads the fixture's state in its frame (its data only), then applies `read` to it here. */
async function fixture<T>(frame: Frame, read: (state: FixtureState & { mode: string }) => T): Promise<T | undefined> {
  const state = await frame.evaluate(() => {
    const found = (window as unknown as { fixture?: FixtureState & { mode: string } }).fixture;
    return found ? { mode: found.mode, inits: found.inits, received: found.received, saved: found.saved } : undefined;
  });
  return state ? read(state as FixtureState & { mode: string }) : undefined;
}

/** Makes the hub's page hidden or visible, as switching apps on a phone does (H13). */
async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (value ? 'hidden' : 'visible'),
    });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test.beforeEach(async ({ context, page, backend }) => {
  await context.addInitScript(recordPorts);
  await join(page, backend);
});

// Playwright's route does not see requests that pass through a service worker in WebKit (its docs: block workers when
// routing). This test cuts the saves API with page.route to see the hub without sync, so its page runs without workers.
test.describe('without sync', () => {
  test.use({ serviceWorkers: 'block' });

  test('/play/hello: the handshake completes, a tap saves to IndexedDB, and a reload restores it', async ({ page }) => {
    // The hub's own rules, without sync: the saves API is out of reach, so nothing is pushed.
    await page.route('**/api/saves/**', (route) => route.abort());
    await page.goto(url('hello'));
    const tap = page.frameLocator('iframe.game-frame').locator('#tap');
    await expect(tap).toBeEnabled();
    for (let i = 0; i < 3; i++) await tap.click();
    await expect.poll(async () => (await record(page, 'hello'))?.data).toMatchObject({ taps: 3 });
    expect(await record(page, 'hello')).toMatchObject({ version: 3, unpushed: 1, base: null });

    await page.reload();
    await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toHaveText('3');
    await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  });
});

test('offline after the game has loaded: a tap is still answered saved ok and is in IndexedDB', async ({
  page,
  context,
}) => {
  await page.goto(url('hello'));
  const tap = page.frameLocator('iframe.game-frame').locator('#tap');
  await expect(tap).toBeEnabled();
  await context.setOffline(true);
  await tap.click();
  await expect.poll(async () => (await record(page, 'hello'))?.data).toMatchObject({ taps: 1 });
  const frame = await gameFrame(page, 'hello');
  await expect
    .poll(() => frame.evaluate(() => (globalThis as unknown as { __portLog: { type: unknown }[] }).__portLog))
    .toContainEqual({ type: 'saved', requestId: '1', ok: true });
  await context.setOffline(false);
});

test('a game that navigates its own frame: the new document changes nothing, and the session ends', async ({
  page,
}) => {
  await page.goto(url('wanderer'));
  await expect(page.getByText('The game has stopped.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.locator('iframe.game-frame')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await record(page, 'wanderer')).toMatchObject({ data: { step: 1 }, version: 1 });
  expect(await setAside(page, 'wanderer')).toEqual([]);
});

test('a hello that names another version never gets init, and the hub shows the error after 10 s', async ({ page }) => {
  await page.clock.install();
  await page.goto(url('other-version'));
  const frame = await gameFrame(page, 'other-version');
  await expect.poll(() => fixture(frame, (state) => state.inits.length)).toBe(0);
  // The installed clock runs with real time until paused, and loading the page under load can take seconds of it.
  // Pause it 1 s ahead of the page's time: a busy machine can let more than a few ms pass between reading the time
  // and pausing, and `pauseAt` refuses a time in the past. Then leave a wide margin on each side of the 10 s: at most
  // 1 + 4 = 5 s more before the first look (so it holds while loading took under 5 s), and at least 4 + 7 = 11 s
  // more before the second, so the timeout must have fired.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
  await page.clock.fastForward(HANDSHAKE_TIMEOUT_MS - 6_000);
  expect(await fixture(frame, (state) => state.inits.length)).toBe(0);
  await expect(page.getByText('This game did not open.')).toBeHidden();
  await page.clock.fastForward(7_000);
  await expect(page.getByText('This game did not open.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('a hidden page gets pause, and resume when it is visible again', async ({ page }) => {
  await page.goto(url('saver'));
  const frame = await gameFrame(page, 'saver');
  await expect.poll(() => fixture(frame, (state) => state.inits.length)).toBe(1);
  await setHidden(page, true);
  await expect
    .poll(() => fixture(frame, (s) => s.received.filter((m) => m.via === 'port').map((m) => m.type)))
    .toEqual(['pause']);
  await setHidden(page, false);
  await expect
    .poll(() => fixture(frame, (s) => s.received.filter((m) => m.via === 'port').map((m) => m.type)))
    .toEqual(['pause', 'resume']);
});

test('a stale session (rules 2 and 10): its save is set aside, and the game restarts once on the new save', async ({
  page,
}) => {
  await page.goto(url('saver'));
  const first = await gameFrame(page, 'saver');
  await expect.poll(() => fixture(first, (state) => state.inits.length)).toBe(1);
  expect(await first.evaluate(() => (window as unknown as { fixture: FixtureState }).fixture.save({ n: 1 }))).toEqual({
    tohe: true,
    type: 'saved',
    requestId: '1',
    ok: true,
  });
  expect(await record(page, 'saver')).toMatchObject({ data: { n: 1 }, version: 1 });

  // 1. The page is hidden, so the restart waits.
  await setHidden(page, true);
  await expect.poll(() => fixture(first, (s) => s.received.some((m) => m.type === 'pause'))).toBe(true);
  // 2. The record moves on under the session, as a pull would.
  await page.evaluate(() =>
    (window as unknown as { __toheTest: TestHook }).__toheTest.replaceRecord('saver', { n: 100 }),
  );
  expect(await record(page, 'saver')).toMatchObject({ data: { n: 100 }, version: 2 });
  // 3. The old session saves.
  const answer = await first.evaluate(() => (window as unknown as { fixture: FixtureState }).fixture.save({ n: 2 }));
  // 4. Set aside, answered ok, the record unchanged.
  expect(answer).toMatchObject({ requestId: '2', ok: true });
  expect(await setAside(page, 'saver')).toMatchObject([{ data: { n: 2 }, reason: 'stale-session' }]);
  expect(await record(page, 'saver')).toMatchObject({ data: { n: 100 }, version: 2 });
  await page.waitForTimeout(300);
  expect(first.isDetached()).toBe(false);

  // 5. Visible again: the game restarts once, and its new init carries the record's save.
  await setHidden(page, false);
  await expect.poll(() => first.isDetached()).toBe(true);
  const second = await gameFrame(page, 'saver');
  await expect.poll(() => fixture(second, (state) => state.inits.map((i) => i.save))).toEqual([{ n: 100 }]);
  await expect(page.getByText('Your newest save is here.')).toBeVisible();
  await second.evaluate(() => Object.assign(window, { marker: 1 }));
  await page.waitForTimeout(1_000);
  expect(second.isDetached()).toBe(false);
  expect(await second.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);
  await expect(page.locator('iframe.game-frame')).toHaveCount(1);
});

test('two tabs: the second waits with the other-tab line, and starts by itself when the first closes', async ({
  page,
  context,
}) => {
  await page.goto(url('hello'));
  await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  const second = await context.newPage();
  await second.goto(url('hello'));
  await expect(second.getByText('This game is open in another tab.')).toBeVisible();
  await expect(second.locator('iframe.game-frame')).toHaveCount(0);
  await page.close();
  await expect(second.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  await expect(second.getByText('This game is open in another tab.')).toBeHidden();
});

test('/play/nope shows the not-found view, with the way back to the shelf', async ({ page }) => {
  await page.goto(url('nope'));
  await expect(page.getByRole('heading', { name: 'There is no such page.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Games', exact: true })).toHaveAttribute('href', '/play/');
});

test('the shelf has a card with Play for each game, and the back button returns to it (look §5)', async ({ page }) => {
  await page.goto(url(''));
  await expect(page.getByRole('heading', { name: 'Tò He', level: 1 })).toBeVisible();
  for (const title of ['Hello', 'Fixture: saver', 'Fixture: wanderer']) {
    await expect(page.getByRole('link', { name: `Play ${title}` })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Games', exact: true })).toHaveCount(0);
  // Pictures come from each game's own origin (ADR-0013). For someone new a game with a poster takes the stage.
  await expect(page.locator(`img[src="${gameOrigin('hello')}/${helloVersion}/cover.svg"]`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hex Defense', level: 2 })).toBeVisible();

  await page.getByRole('link', { name: 'Play Hello' }).click();
  await expect(page).toHaveURL(url('hello'));
  await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  const back = page.getByRole('link', { name: 'Games', exact: true });
  await expect(back).toHaveAttribute('href', '/play/');
  await back.click();
  await expect(page).toHaveURL(url(''));
  await expect(page.locator('iframe.game-frame')).toHaveCount(0);
});

test('the game just played takes the stage, and Continue goes on with it (look §5)', async ({ page }) => {
  await page.goto(url('hello'));
  const tap = page.frameLocator('iframe.game-frame').locator('#tap');
  await tap.click();
  await expect(tap).toContainText('1');
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hello', level: 2 })).toBeVisible();
  await expect(page.getByText('Played today')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Play Hello' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Continue Hello' }).click();
  await expect(tap).toContainText('1');
});

test('on a phone held sideways the stage leaves the way to the profile, and its button, in reach', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 360 });
  await page.goto(url(''));
  await expect(page.getByRole('link', { name: 'Play Hex Defense' })).toBeInViewport({ ratio: 1 });
  await page.locator('.shelf-head a').last().click();
  await expect(page).toHaveURL(url('me'));
});

test('the sound switch reaches the game during play, and holds on this device (ADR-0013)', async ({ page }) => {
  await page.goto(url('hello'));
  await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  await page.getByRole('button', { name: 'Sound off' }).click();
  await expect(page.getByRole('button', { name: 'Sound on' })).toBeVisible();
  const frame = await gameFrame(page, 'hello');
  await expect
    .poll(() => frame.evaluate(() => (globalThis as unknown as { __portLog: { type: unknown }[] }).__portLog))
    .toContainEqual(expect.objectContaining({ type: 'settings' }));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sound on' })).toBeVisible();
});

test("the game's frame has the game's own origin, and messages from another frame or origin are ignored", async ({
  page,
}) => {
  await page.goto(url('hello'));
  const tap = page.frameLocator('iframe.game-frame').locator('#tap');
  await expect(tap).toBeEnabled();
  const frame = await gameFrame(page, 'hello');
  expect(await frame.evaluate(() => location.origin)).toBe(gameOrigin('hello'));
  expect(await page.locator('iframe.game-frame').getAttribute('src')).toBe(
    `${gameOrigin('hello')}/${helloVersion}/index.html#hub=${encodeURIComponent(e2eOrigins().play)}`,
  );
  expect(await page.locator('iframe.game-frame').getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');

  // Forged from the hub's own window, and from a frame on another game's origin.
  await page.evaluate((version) => {
    window.postMessage({ tohe: true, type: 'hello', protocol: 1, id: 'hello', version }, '*');
    window.postMessage({ tohe: true, type: 'save', requestId: 'forged', data: { taps: 999 } }, '*');
  }, helloVersion);
  await page.evaluate(
    (src) => {
      const forger = document.createElement('iframe');
      forger.src = src;
      forger.id = 'forger';
      document.body.append(forger);
    },
    `${gameOrigin('saver')}/1.0.0/forge.html?id=hello&version=${helloVersion}`,
  );
  await expect.poll(() => page.frames().some((f) => f.url().includes('forge.html'))).toBe(true);
  const forger = page.frames().find((f) => f.url().includes('forge.html')) as Frame;
  await expect.poll(() => fixture(forger, (state) => state.mode)).toBe('forge');

  await tap.click();
  await expect.poll(async () => (await record(page, 'hello'))?.data).toMatchObject({ taps: 1 });
  await page.waitForTimeout(500);
  expect(await record(page, 'hello')).toMatchObject({ data: { taps: 1 }, version: 1 });
  await expect(page.locator('iframe.game-frame')).toHaveCount(1);
  await expect(page.getByText('Your newest save is here.')).toBeHidden();
  expect(frame.isDetached()).toBe(false);

  // One game's origin serves none of another game's files (ADR-0008, decision 2).
  expect((await page.request.get(`${gameOrigin('saver')}/1.0.0/fixture.js`)).status()).toBe(200);
  expect((await page.request.get(`${gameOrigin('hello')}/1.0.0/fixture.js`)).status()).toBe(404);
  expect((await page.request.get(`${gameOrigin('saver')}/${helloVersion}/index.html`)).status()).toBe(404);
  expect((await page.request.get(`${gameOrigin('hello')}/${helloVersion}/index.html`)).status()).toBe(200);
});

test("during a handshake, a matching hello from the hub's own window or from another origin gets no init (H4)", async ({
  page,
}) => {
  // The other-version fixture never says a valid hello, so the hub waits for one for 10 s: forge it meanwhile.
  await page.goto(url('other-version'));
  const frame = await gameFrame(page, 'other-version');
  await expect.poll(() => fixture(frame, (state) => state.mode)).toBe('wrong-version');
  const hello = { tohe: true, type: 'hello', protocol: 1, id: 'other-version', version: '1.0.0' };

  // From the hub's own window: the right origin for nothing, and not the frame.
  await page.evaluate((message) => window.postMessage(message, '*'), hello);
  // From a frame on another game's origin: neither the frame nor the game's origin.
  await page.evaluate(
    (src) => {
      const forger = document.createElement('iframe');
      forger.src = src;
      document.body.append(forger);
    },
    `${gameOrigin('saver')}/1.0.0/forge.html?id=other-version&version=1.0.0`,
  );
  await expect.poll(() => page.frames().some((f) => f.url().includes('forge.html'))).toBe(true);
  const forger = page.frames().find((f) => f.url().includes('forge.html')) as Frame;
  await expect.poll(() => fixture(forger, (state) => state.mode)).toBe('forge');

  await page.waitForTimeout(1_000);
  expect(await fixture(frame, (state) => state.inits.length)).toBe(0);
  expect(await fixture(frame, (state) => state.received.filter((m) => m.type === 'init').length)).toBe(0);
  expect(await record(page, 'other-version')).toBeUndefined();
  await expect(page.locator('iframe.game-frame')).toHaveCount(1);
  expect(frame.isDetached()).toBe(false);
});

test.describe('on a phone (ADR-0013)', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 800, height: 400 } });

  test('a portrait game held sideways is covered and paused, and resumes when the phone is turned back', async ({
    page,
  }) => {
    await page.goto(url('hello'));
    await expect(page.getByText('Turn your phone upright to play.')).toBeVisible();
    const frame = await gameFrame(page, 'hello');
    const portLog = () => frame.evaluate(() => (globalThis as unknown as { __portLog: { type: unknown }[] }).__portLog);
    await expect.poll(async () => (await portLog()).map((m) => m.type)).toContain('pause');
    await page.setViewportSize({ width: 400, height: 800 });
    await expect(page.getByText('Turn your phone upright to play.')).toBeHidden();
    await expect.poll(async () => (await portLog()).map((m) => m.type)).toContain('resume');
    await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  });
});
