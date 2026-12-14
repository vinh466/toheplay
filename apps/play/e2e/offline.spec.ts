// The hub and a game offline, and the hub as an installable web app (packet K5c, "Scope" 5 and O9), in Chromium and
// WebKit. Each test has a browser context of its own, so no service worker or cache passes from one test to another;
// the restart test uses a profile folder of its own, deleted at the end.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, Frame, Page } from '@playwright/test';
import { CHROMIUM_ARGS, e2eOrigins } from './harness.ts';
import { type Backend, expect, join as joinNewPlayer, test, watchCsp } from './support.ts';

/** How long a test waits for a service worker to become active. `[A]`: not measured. */
const WORKER_WAIT_MS = 10_000;

const url = (path: string) => `${e2eOrigins().play}/play/${path}`;
const gameOrigin = (id: string) => e2eOrigins().games[id] as string;

interface TestHook {
  record(gameId: string): Promise<{ data: unknown } | undefined>;
}

const record = (page: Page, gameId: string) =>
  page.evaluate((id) => (window as unknown as { __toheTest: TestHook }).__toheTest.record(id), gameId);

/** Waits, in a document, until the service worker that controls its URL is activated; returns the worker's state. */
function activeWorker(target: Page | Frame): Promise<string> {
  return target.evaluate(async (timeout) => {
    const late = new Promise<undefined>((done) => setTimeout(() => done(undefined), timeout));
    const worker = (await Promise.race([navigator.serviceWorker.ready, late]))?.active;
    if (!worker) return 'none';
    if (worker.state !== 'activated') {
      await Promise.race([
        new Promise<void>((done) =>
          worker.addEventListener('statechange', () => worker.state === 'activated' && done()),
        ),
        late,
      ]);
    }
    return worker.state;
  }, WORKER_WAIT_MS);
}

/** Whether a service worker serves the document. */
const controlled = (target: Page | Frame) => target.evaluate(() => Boolean(navigator.serviceWorker.controller));

/** The game's frame in the hub's page, once its document is on the game's origin. */
async function gameFrame(page: Page, id: string): Promise<Frame> {
  await expect.poll(() => page.frames().some((f) => f.url().startsWith(`${gameOrigin(id)}/`))).toBe(true);
  return page.frames().find((f) => f.url().startsWith(`${gameOrigin(id)}/`)) as Frame;
}

/** Online: joins, opens /play/hello and waits until the hub's worker and the game's worker are both active. */
async function visitOnline(context: BrowserContext, backend: Backend): Promise<void> {
  const page = context.pages()[0] ?? (await context.newPage());
  await joinNewPlayer(page, backend);
  await page.goto(url('hello'));
  await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
  expect(await activeWorker(page), "the hub's worker").toBe('activated');
  expect(await activeWorker(await gameFrame(page, 'hello')), "hello's worker").toBe('activated');
  // One tab per game (the Web Lock): the offline page below is the only one.
  await page.close();
}

/** Offline: opens /play/hello in a new page; the hub opens, hello starts from its worker, and a tap is stored. */
async function playOffline(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  // The browser really is offline: the games host cannot be reached.
  expect(
    await page.evaluate(
      (origin) =>
        fetch(`${origin}/`).then(
          () => 'reached',
          () => 'failed',
        ),
      gameOrigin('hello'),
    ),
  ).toBe('failed');
  await page.goto(url('hello'));
  const tap = page.frameLocator('iframe.game-frame').locator('#tap');
  await expect(tap).toBeEnabled();
  expect(await controlled(page), "the hub's page is served by its worker").toBe(true);
  expect(await controlled(await gameFrame(page, 'hello')), "hello's document is served by its worker").toBe(true);
  await tap.click();
  await expect.poll(async () => (await record(page, 'hello'))?.data).toMatchObject({ taps: 1 });
}

test('offline after one online visit: the hub opens, hello starts, and a tap is saved to IndexedDB', async ({
  context,
  backend,
}) => {
  await visitOnline(context, backend);
  await context.setOffline(true);
  try {
    await playOffline(context);
  } finally {
    await context.setOffline(false);
  }
});

test('offline after the browser is closed and opened again with the same storage', async ({
  playwright,
  browserName,
  backend,
}) => {
  const profile = mkdtempSync(join(tmpdir(), 'toheplay-play-e2e-profile-'));
  const launch = async (offline: boolean) => {
    const context = await playwright[browserName].launchPersistentContext(profile, {
      ignoreHTTPSErrors: true,
      offline,
      ...(browserName === 'chromium' ? { args: CHROMIUM_ARGS } : {}),
    });
    await watchCsp(context);
    return context;
  };
  try {
    const online = await launch(false);
    try {
      await visitOnline(online, backend);
    } finally {
      await online.close();
    }
    const offline = await launch(true);
    try {
      await playOffline(offline);
    } finally {
      await offline.close();
    }
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
});

test('the hub is an installable web app: a manifest scoped to /play/ and PNG icons of the sizes it names', async ({
  page,
}) => {
  await page.goto(url(''));
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/play/manifest.webmanifest');
  const response = await page.request.get(`${e2eOrigins().play}${href}`);
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as {
    name: string;
    start_url: string;
    scope: string;
    display: string;
    icons: { src: string; sizes: string; type: string }[];
  };
  expect(manifest).toMatchObject({ name: 'Tò He', start_url: '/play/', scope: '/play/', display: 'standalone' });
  const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  const icons = [
    ...manifest.icons.map((icon) => ({ src: icon.src, size: Number(icon.sizes.split('x')[0]) })),
    { src: appleIcon as string, size: 180 },
  ];
  expect(icons.map((icon) => icon.size).sort()).toEqual([180, 192, 512]);
  for (const icon of icons) {
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, icon.src);
    expect(size, icon.src).toEqual([icon.size, icon.size]);
  }
});
