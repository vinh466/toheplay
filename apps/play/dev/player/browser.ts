// The agent's own browser (packet dev-form, V8): Chromium the size of a phone, which stays open between calls.
import { type Browser, type BrowserContext, type BrowserContextOptions, chromium } from '@playwright/test';
import { SCREEN } from './steps.ts';

/**
 * Has Mesa draw instead of Chromium's own software renderer. On a machine without a graphics card a land of Hex Defense
 * is then drawn about three times as fast (docs/research/2027-01-01-the-agents-dev-loop.md §4).
 */
const MESA = ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];

/** One dot of the picture for each of the page's, so that a place in a picture is a place to tap. */
export const PHONE = {
  viewport: SCREEN,
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  locale: 'vi-VN',
} as const satisfies BrowserContextOptions;

export type State = Exclude<BrowserContextOptions['storageState'], string | undefined>;

async function canDraw(browser: Browser): Promise<boolean> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  } finally {
    await page.close();
  }
}

/** Chromium with Mesa where the machine has it, else as it comes; `flags`: what else it is told. */
export async function openBrowser(
  flags: readonly string[] = [],
): Promise<{ browser: Browser; draws: 'Mesa' | 'SwiftShader' }> {
  const signals = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };
  const fast = await chromium.launch({ ...signals, args: [...MESA, ...flags] }).catch(() => undefined);
  if (fast && (await canDraw(fast).catch(() => false))) return { browser: fast, draws: 'Mesa' };
  await fast?.close();
  return { browser: await chromium.launch({ ...signals, args: [...flags] }), draws: 'SwiftShader' };
}

/**
 * What the hub and a game say to each other (Game Contract §5), heard in the game's frame: the hub's `init`, with the
 * save it gives, and the game's `ready`, over the port that came with it. So time is held only once a game runs,
 * whatever the game is, and a scene that was not given is noticed.
 */
export async function hearGame(at: Pick<BrowserContext, 'addInitScript'>): Promise<void> {
  await at.addInitScript(() => {
    const isOf = (message: unknown, type: string): message is { save?: unknown } =>
      typeof message === 'object' &&
      message !== null &&
      'tohe' in message &&
      'type' in message &&
      message.type === type;
    addEventListener('message', ({ data }) => {
      if (isOf(data, 'init')) Object.assign(globalThis, { toheGiven: { save: data.save } });
    });
    const send = MessagePort.prototype.postMessage as (this: MessagePort, ...args: unknown[]) => void;
    MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
      if (isOf(args[0], 'ready')) Object.assign(globalThis, { toheIsReady: true });
      send.apply(this, args);
    } as MessagePort['postMessage'];
  });
}

/** A browser of its own for a player: its cookies and what the hub keeps on the device. */
export async function openDevice(browser: Browser, state?: State): Promise<BrowserContext> {
  const context = await browser.newContext({ ...PHONE, ...(state && { storageState: state }) });
  await hearGame(context);
  return context;
}
