// The agent's player (packet dev-form, V6 to V9): signs in once, does one step after the other, and says after each what
// came of it. What went wrong since the last call stands at the end of each answer.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext } from '@playwright/test';
import { GAME_HOST_PREFIX } from '@toheplay/contract';
import { ask } from '../ask.ts';
import { BUILD_HEADER } from '../door.ts';
import { sourceGames } from '../games.ts';
import type { Standing } from '../part.ts';
import { DEV_FOLDER, repoRoot } from '../place.ts';
import { type Account, beginSignIn, ensurePlayer } from '../sign-in.ts';
import { openDevice, type State } from './browser.ts';
import { giveSave, readScene, whyNotTaken, writeScene } from './scenes.ts';
import { Screen, SETTLE_MS } from './screen.ts';
import type { Step } from './steps.ts';
import type { Target } from './target.ts';
import { Trouble } from './trouble.ts';
import { changesOf } from './words.ts';

const SHOTS = join(DEV_FOLDER, 'shots/agent');
/** What is played there was built from `main`, and may know other saves than this worktree's game. */
const NOT_KNOWN_ON_UAT = 'whether the game took it up is not known on uat: see';

export interface Answer {
  readonly text: string;
  /** Every step was done, and nothing is broken. */
  readonly isWell: boolean;
}

export class Player {
  private readonly target: Target;
  private readonly browser: Browser;
  private context: BrowserContext | undefined;
  private screen: Screen | undefined;
  /** The player just signed in, before any game: every scene begins from it. */
  private state: State | undefined;
  private readonly trouble = new Trouble();
  private standings: Standing[] = [];
  /** The builds the open page is made of, by part. */
  private readonly builds = new Map<string, string>();

  constructor(target: Target, browser: Browser) {
    this.target = target;
    this.browser = browser;
  }

  /** `account`: another than the target's own, for a player without a save. */
  async signIn(account: Account = this.target.account): Promise<void> {
    const { play, invite } = this.target;
    await ensurePlayer(play, account, invite);
    await this.leave();
    const context = await openDevice(this.browser);
    try {
      const { path, cookies } = await beginSignIn(play, account.subject);
      await context.addCookies(cookies.map((cookie) => toBrowser(cookie, new URL(play).hostname)));
      const page = await context.newPage();
      await page.goto(`${play}${path}`);
      await page.waitForURL(`${play}/play/`);
      this.state = await context.storageState({ indexedDB: true });
    } finally {
      await context.close();
    }
  }

  async do(steps: readonly Step[]): Promise<Answer> {
    const said: string[] = [];
    let isWell = true;
    let shots = 0;
    for (const step of steps) {
      const from = performance.now();
      const { verb, ...what } = step;
      const words = Object.values(what).filter((word) => word !== '');
      const title = `> ${[verb.replace('-at', ''), words.join(verb === 'scene' ? '/' : ',')].filter(Boolean).join(' ')}`;
      const took = () => `  [${((performance.now() - from) / 1000).toFixed(1)} s]`;
      try {
        const named = step.verb === 'shot' && !step.name ? { ...step, name: `shot-${++shots}` } : step;
        const lines = await this.one(named);
        said.push(`${title}${took()}`, ...lines.map(indented));
      } catch (error) {
        said.push(`${title}${took()}  FAILED`, indented(error instanceof Error ? error.message : String(error)));
        isWell = false;
        break;
      }
    }
    const wrong = await this.whatIsWrong();
    return { text: [...said, ...wrong, ...this.whatIsOld()].join('\n'), isWell: isWell && wrong.length === 0 };
  }

  private async one(step: Step): Promise<string[]> {
    switch (step.verb) {
      case 'open':
        await this.open(step.game);
        return this.here.words();
      case 'scene':
        return this.begin(step.game, step.scene);
      case 'new': {
        if (this.target.name !== 'dev') throw new Error('only on dev: on uat every player stays');
        const id = randomBytes(4).toString('hex');
        await this.signIn({ subject: `dev-new-${id}`, username: `moi.${id}` });
        return ['a player who was never here'];
      }
      case 'tap':
        return this.changed(() => this.here.tap(step.name));
      case 'tap-at':
        return this.changed(() => this.here.tapAt(step.x, step.y));
      case 'key':
        return this.changed(() => this.here.key(step.key));
      case 'run':
        return this.changed(async () => this.here.pass(step.seconds * 1000), 0);
      case 'see':
        return this.here.words();
      case 'shot': {
        mkdirSync(SHOTS, { recursive: true });
        const path = join(SHOTS, `${step.name}.png`);
        await this.here.page.screenshot({ path });
        return [path];
      }
      case 'keep':
        return this.keep(step.scene);
      case 'close':
        // The one who listens closes the browser once the answer is out (serve.ts).
        return [];
    }
  }

  private get here(): Screen {
    if (!this.screen) throw new Error('nothing is open yet: open <game>, or scene <game>/<name>');
    return this.screen;
  }

  /** Closes the page, so that no other holds the game or pushes its save. */
  private async leave(): Promise<void> {
    this.screen = undefined;
    this.builds.clear();
    await this.context?.close();
    this.context = undefined;
  }

  private async open(game: string): Promise<void> {
    const games = sourceGames(join(repoRoot, 'games')).map(({ manifest }) => manifest.id);
    // The hub says it too, but only the patience with a slow game would end the wait for it.
    if (game !== '' && !games.includes(game)) throw new Error(`no game "${game}"; there are: ${games.join(', ')}`);
    // The same device in a new browser context: a clock that was held once is held for every later page of its context.
    const device = (await this.context?.storageState({ indexedDB: true })) ?? this.state;
    await this.leave();
    this.context = await openDevice(this.browser, device);
    this.screen = await Screen.open(this.context, this.target.play, game, {
      trouble: (line) => this.trouble.note(line),
      document: (url, headers) => {
        const { host } = new URL(url);
        const build = headers[BUILD_HEADER.toLowerCase()];
        const part = host.startsWith(GAME_HOST_PREFIX) ? host.slice(GAME_HOST_PREFIX.length).split('.')[0] : 'hub';
        if (build && part) this.builds.set(part, build);
      },
    });
  }

  private async begin(game: string, scene: string): Promise<string[]> {
    const at = { root: repoRoot, game, scene };
    const save = readScene(at);
    // On a device that never saw the game: the hub then takes the server's save.
    await this.leave();
    const taken: ReturnType<typeof whyNotTaken> =
      this.target.name === 'dev' ? whyNotTaken(at) : Promise.resolve({ remark: NOT_KNOWN_ON_UAT });
    const cookie = (this.state?.cookies ?? []).map(({ name, value }) => `${name}=${value}`).join('; ');
    await giveSave(this.target.play, cookie, this.profileId, game, save);
    await this.open(game);
    const { why, remark } = await taken;
    if (why) throw new Error(`the game does not take this scene up: ${why}`);
    return [...(remark ? [`(${remark})`] : []), ...(await this.here.words())];
  }

  /** The id of the player, as the hub wrote it on the device. */
  private get profileId(): string {
    const found = /"key":"profile","value":\{"id":"([0-9a-f-]+)"/.exec(JSON.stringify(this.state?.origins));
    if (!found?.[1]) throw new Error('the hub keeps no profile on the device');
    return found[1];
  }

  private async keep(scene: string): Promise<string[]> {
    const game = /^\/play\/([a-z0-9-]+)$/.exec(this.here.path)?.[1];
    if (!game) throw new Error('no game is open');
    const save = await this.here.save();
    if (!save) throw new Error('the game has not saved anything yet');
    const file = await writeScene({ root: repoRoot, game, scene }, save.data);
    return [file, `the game's last save, of ${save.ago.toFixed(1)} s ago`];
  }

  /** Does something, lets it come to rest, and says which words are others now. */
  private async changed(act: () => Promise<unknown>, settle = SETTLE_MS): Promise<string[]> {
    const before = await this.here.words();
    const what = await act();
    await this.here.pass(settle);
    return [...(typeof what === 'string' ? [what] : []), ...changesOf(before, await this.here.words())];
  }

  /** What went wrong since the last answer, and what is broken now. */
  private async whatIsWrong(): Promise<string[]> {
    const lines: string[] = [];
    this.standings = await this.target.standing(this.screen?.path ?? '/play/').catch(() => []);
    for (const { id, error } of this.standings)
      if (error) lines.push(`BROKEN: ${id} does not build, and the last good one goes on`, indented(error));
    const trouble = await this.trouble.take(async (url) => (await ask(url)).body);
    if (trouble.length > 0) lines.push('WRONG since the last call:', ...trouble.map(indented));
    return lines;
  }

  /** No fault, but easily taken for one: the page is of a build before the last change. */
  private whatIsOld(): string[] {
    const old = this.standings.filter(({ id, build }) => this.builds.has(id) && this.builds.get(id) !== build);
    if (old.length === 0) return [];
    return [`OLD: ${old.map(({ id }) => id).join(', ')} changed since this page was opened; open it again to see it`];
  }
}

const indented = (text: string): string =>
  text
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');

/** A `Set-Cookie` header as Playwright takes one. */
function toBrowser(cookie: string, domain: string) {
  const pair = cookie.split(';')[0] as string;
  const at = pair.indexOf('=');
  const flags = { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' } as const;
  return { name: pair.slice(0, at), value: pair.slice(at + 1), domain, ...flags };
}
