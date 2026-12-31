// The agent's own browser (packet dev-form, V8): Chromium the size of a phone, which stays open between calls.
import { type Browser, type BrowserContext, type BrowserContextOptions, chromium } from '@playwright/test';

/**
 * Has Mesa draw instead of Chromium's own software renderer. On a machine without a graphics card a land of Thủ Thành
 * is then drawn about three times as fast (docs/research/2027-01-01-the-agents-dev-loop.md §4).
 */
const MESA = ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];

/** One dot of the picture for each of the page's, so that a place in a picture is a place to tap. */
export const PHONE = {
  viewport: { width: 390, height: 780 },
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

/** Chromium with Mesa where the machine has it, else as it comes. */
export async function openBrowser(): Promise<{ browser: Browser; draws: 'Mesa' | 'SwiftShader' }> {
  const signals = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };
  const fast = await chromium.launch({ ...signals, args: MESA }).catch(() => undefined);
  if (fast && (await canDraw(fast).catch(() => false))) return { browser: fast, draws: 'Mesa' };
  await fast?.close();
  return { browser: await chromium.launch(signals), draws: 'SwiftShader' };
}

/** A browser of its own for a player: its cookies and what the hub keeps on the device. */
export async function openDevice(browser: Browser, state?: State): Promise<BrowserContext> {
  const context = await browser.newContext({ ...PHONE, ...(state && { storageState: state }) });
  // Every game says `ready` over the port the hub gave it (Game Contract §5). Listened to here, so that time is held
  // only once a game runs, whatever the game is.
  await context.addInitScript(() => {
    const send = MessagePort.prototype.postMessage as (this: MessagePort, ...args: unknown[]) => void;
    MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
      const [message] = args as [{ tohe?: unknown; type?: unknown } | null];
      if (message?.tohe === true && message.type === 'ready') Object.assign(globalThis, { toheIsReady: true });
      send.apply(this, args);
    } as MessagePort['postMessage'];
  });
  return context;
}
