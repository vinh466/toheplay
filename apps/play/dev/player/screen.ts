// One page of the agent's, whose time stands still between two steps (packet dev-form, V7). It loads in real time and is
// held once the game runs: held before, the hub's own patience with a game would end on the first step.
import type { BrowserContext, Frame, Page } from '@playwright/test';
import { GAME_HOST_PREFIX } from '@toheplay/contract';
import type { Size } from './steps.ts';
import { linesOf } from './words.ts';

/**
 * Time moves on by this much at once, with one picture for each. As much as Hex Defense takes for one picture, so its own
 * steps are as many as without us; half of it was as exact and a third slower.
 */
const STEP_MS = 100;
/** The clock can only be held at a time that has not come yet, on a busy machine too. */
const AHEAD_MS = 1500;
const MOST_AHEAD_MS = 10_000;
/**
 * What a tap sets off has mostly come to rest after this. It is also what lies between two taps in one call: less than
 * half a second is a double tap or a finger that slipped, and a game may rightly not take it for an answer.
 */
export const SETTLE_MS = 600;
/** How long a game may take to run. */
const PATIENCE_MS = 25_000;
/** What a finger looks for, in the order of who is meant when two have the same words. */
const ROLES = ['button', 'link', 'tab', 'radio', 'checkbox', 'switch', 'menuitem', 'option', 'slider'] as const;

/** What a page tells while nobody looks. */
export interface Listener {
  /** Something went wrong. */
  trouble(line: string): void;
  /** A document came, of this address and with these headers. */
  document(url: string, headers: Readonly<Record<string, string>>): void;
}

export class Screen {
  readonly page: Page;
  private readonly play: string;

  private constructor(page: Page, play: string) {
    this.page = page;
    this.play = play;
  }

  /** `path`: such as `hex-defense`, or nothing for the shelf. Resolves with time held. */
  static async open(
    context: BrowserContext,
    play: string,
    path: string,
    size: Size,
    listener: Listener,
  ): Promise<Screen> {
    const page = await context.newPage();
    await page.setViewportSize(size);
    page.on('pageerror', ({ stack, message }) => listener.trouble(stack ?? message));
    // Chromium writes what the Content Security Policy refused to the console, as an error.
    page.on('console', (line) => line.type() === 'error' && listener.trouble(line.text()));
    page.on('requestfailed', (request) => {
      const why = request.failure()?.errorText;
      // What a page that goes no longer waits for.
      if (why !== 'net::ERR_ABORTED') listener.trouble(`${why} ${request.method()} ${request.url()}`);
    });
    page.on('response', (answer) => {
      const [status, url] = [answer.status(), answer.url()];
      if (status >= 400) listener.trouble(`${status} ${answer.request().method()} ${url}`);
      if (answer.request().isNavigationRequest()) listener.document(url, answer.headers());
    });
    await page.clock.install();
    const screen = new Screen(page, play);
    await page.goto(`${play}/play/${path}`);
    await screen.untilItRuns(path !== '');
    await screen.hold();
    return screen;
  }

  /** The game's frame, when one is open. */
  get game(): Frame | undefined {
    return this.page.frames().find((frame) => new URL(frame.url(), this.play).host.startsWith(GAME_HOST_PREFIX));
  }
  get path(): string {
    return new URL(this.page.url()).pathname;
  }

  private async untilItRuns(isGame: boolean): Promise<void> {
    const end = performance.now() + PATIENCE_MS;
    const hub = this.page.mainFrame();
    while (performance.now() < end) {
      // What the hub says when it cannot open a game, and the page of a sign-in that is over.
      const said = await hub.evaluate(() => document.querySelector('[role=alert]')?.textContent).catch(() => undefined);
      if (said) throw new Error(`the hub says: ${said}`);
      const there = isGame
        ? await this.game?.evaluate(() => 'toheIsReady' in globalThis).catch(() => false)
        : await hub.evaluate(() => document.querySelector('#root h1') !== null).catch(() => false);
      if (there) return;
      await new Promise((wait) => setTimeout(wait, 30));
    }
    throw new Error(`nothing ran within ${PATIENCE_MS / 1000} s; the screen says: ${(await this.words()).join(' | ')}`);
  }

  private async hold(): Promise<void> {
    for (let ahead = AHEAD_MS; ; ahead *= 2) {
      const frames = this.page.frames();
      const times = await Promise.all(frames.map((frame) => frame.evaluate(() => Date.now()).catch(() => 0)));
      try {
        await this.page.clock.pauseAt(new Date(Math.max(...times) + ahead));
        break;
      } catch (error) {
        // The machine was so busy that this time has gone by already.
        if (ahead > MOST_AHEAD_MS || !/to the past/.test(String(error))) throw error;
      }
    }
    await this.pass(SETTLE_MS);
  }

  /** Lets so much time go by, as fast as the machine draws it. */
  async pass(ms: number): Promise<void> {
    for (let gone = 0; gone < ms; gone += STEP_MS) {
      const step = Math.min(STEP_MS, ms - gone);
      await this.page.clock.fastForward(step);
      await this.moveOn(step);
    }
  }

  /** What the browser moves by itself, styles and animations, has a clock of its own that is not held: it goes along. */
  private async moveOn(ms: number): Promise<void> {
    const frames = [this.page.mainFrame(), this.game].filter((frame) => frame !== undefined);
    const move = (by: number): void => {
      for (const one of document.getAnimations())
        if (one.playState === 'running') one.currentTime = Number(one.currentTime ?? 0) + by;
    };
    // A page that is just going has nothing left to move.
    await Promise.all(frames.map((frame) => frame.evaluate(move, ms).catch(() => undefined)));
  }

  /**
   * Waits until all pictures asked for are drawn. Time goes by faster than this machine draws a whole land, and without
   * this the next step that needs a picture would wait for hundreds of them, and look as if it had no end.
   */
  async drawn(): Promise<void> {
    await this.page.screenshot({ clip: { x: 0, y: 0, width: 1, height: 1 } });
  }

  /** The words on the screen: the hub's, then the game's. */
  async words(): Promise<string[]> {
    const frames = [this.page.mainFrame(), this.game].filter((frame) => frame !== undefined);
    const outlines = await Promise.all(frames.map((frame) => frame.locator('body').ariaSnapshot()));
    return outlines.flatMap(linesOf);
  }

  /** Taps what bears this name, in the game before the hub. Says what it was. */
  async tap(name: string): Promise<string> {
    const frames = [this.game, this.page.mainFrame()].filter((frame) => frame !== undefined);
    for (const exact of [true, false]) {
      for (const frame of frames) {
        for (const role of ROLES) {
          const found = await frame.getByRole(role, { name, exact }).all();
          const [first] = found;
          if (!first) continue;
          // Without motion: while time is held it would never arrive.
          await first.evaluate((element) => element.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
          const box = await first.boundingBox();
          if (!box) continue;
          const state = await first.evaluate(
            (element, { x, y }) => {
              const over = document.elementFromPoint(x, y);
              const isCovered = over !== null && !element.contains(over) && !over.contains(element);
              return {
                name: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim(),
                isOff: element.matches(':disabled, [aria-disabled=true]'),
                cover: isCovered ? (over.getAttribute('aria-label') ?? over.textContent ?? over.tagName).trim() : '',
              };
            },
            await this.within(frame, box),
          );
          await this.tapAt(box.x + box.width / 2, box.y + box.height / 2);
          const more = [
            found.length > 1 && `the first of ${found.length} that have "${name}" in their name`,
            state.isOff && 'it is switched off',
            state.cover && `something lies over it: "${state.cover.slice(0, 60)}"`,
          ].filter(Boolean);
          return `${role} "${state.name}"${more.length > 0 ? ` (${more.join('; ')})` : ''}`;
        }
      }
    }
    const buttons = (await this.words()).filter((line) => /^(button|link|tab|radio|checkbox|switch) /.test(line));
    throw new Error(`nothing to tap is called "${name}"; there are: ${buttons.join(', ') || 'none'}`);
  }

  async tapAt(x: number, y: number): Promise<void> {
    const { width, height } = this.page.viewportSize() as Size;
    if (x < 0 || y < 0 || x >= width || y >= height)
      throw new Error(`${Math.round(x)},${Math.round(y)} lies outside the screen, which is ${width} by ${height}`);
    // Not Playwright's own tap on an element: that waits for the next picture, which does not come while time is held.
    await this.page.touchscreen.tap(x, y);
  }

  /** The middle of a box as its own frame counts. */
  private async within(frame: Frame, box: { x: number; y: number; width: number; height: number }) {
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (frame === this.page.mainFrame()) return { x, y };
    const outer = await (await frame.frameElement()).boundingBox();
    return { x: x - (outer?.x ?? 0), y: y - (outer?.y ?? 0) };
  }

  async key(key: string): Promise<void> {
    await this.game?.evaluate(() => window.focus());
    await this.page.keyboard.press(key);
  }

  /** The save the hub began the game with; `null` when it had none, `undefined` when nobody heard it give one. */
  async given(): Promise<unknown> {
    const heard = await this.game?.evaluate(() => (globalThis as { toheGiven?: { save: unknown } }).toheGiven);
    return heard?.save;
  }

  /** The save the hub holds for the game that is open, and how long ago the game gave it, in seconds. */
  async save(): Promise<{ data: unknown; ago: number } | undefined> {
    const id = this.path.slice('/play/'.length);
    return this.page.evaluate(
      (gameId) =>
        new Promise<{ data: unknown; ago: number } | undefined>((done, fail) => {
          const opening = indexedDB.open('tohe-play');
          opening.onerror = () => fail(opening.error);
          opening.onsuccess = () => {
            const records = opening.result.transaction('records').objectStore('records').getAll();
            records.onerror = () => fail(records.error);
            records.onsuccess = () => {
              opening.result.close();
              const one = (records.result as { gameId: string; data: unknown; updatedAt: number }[]).find(
                (record) => record.gameId === gameId,
              );
              done(one && { data: one.data, ago: (Date.now() - one.updatedAt) / 1000 });
            };
          };
        }),
      id,
    );
  }
}
