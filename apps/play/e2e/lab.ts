// The lab (packet local-loop, L1 to L3): the whole app on a throwaway stack of its own, for a person or an agent to
// open, look at and drive. `pnpm lab` builds first, then runs this.
//
//   pnpm lab                  starts the stack with a signed-in player, prints the addresses, stays up until stopped
//   pnpm lab open             the same behind one link, already signed in, for a person's own browser (front.ts)
//   pnpm lab shots [name...]  saves a picture of every screen (screens.ts), or of those named, and stops
//   pnpm lab studio           the Studio of the tower defense, where its levels are drawn; needs no stack, so no Docker
//
// `pnpm lab` writes `.dev/lab.json`: the addresses, and the player's browser state for Playwright's `storageState`.
// Pictures go to `.dev/shots/<width>x<height>-<theme>/<screen>.png`. Both are git-ignored.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Browser, chromium } from '@playwright/test';
import { type Front, type State, startFront } from './front.ts';
import { CHROMIUM_ARGS, publishStack } from './harness.ts';
import { type Screen, screens, type Tools } from './screens.ts';
import { repoRoot, type Stack, startStack } from './stack.ts';
import { type Backend, join as joinNewPlayer, openBackend } from './support.ts';

const LAB_FILE = join(repoRoot, '.dev/lab.json');
const SHOTS = join(repoRoot, '.dev/shots');
const PLAYER = 'banchoi';
const SIZES = [
  { width: 412, height: 800 },
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
];
const THEMES = ['light', 'dark'] as const;
/** Browser contexts at once: a picture needs a quiet machine more than a fast one `[A]`. */
const AT_ONCE = 3;
/** How long a screen may settle (fonts, an entrance) before its picture `[A]`. */
const SETTLE_MS = 500;

/** Lets a new player in through the hub's own entry flow and returns the browser state that is signed in. */
async function signIn(browser: Browser, backend: Backend, username: string): Promise<State> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'vi-VN' });
  try {
    await joinNewPlayer(await context.newPage(), backend, username);
    return await context.storageState({ indexedDB: true });
  } finally {
    await context.close();
  }
}

/** Takes the pictures of one size and theme; returns what went wrong, one line per screen. */
async function shoot(
  browser: Browser,
  tools: Tools,
  player: string,
  wanted: readonly Screen[],
  size: { width: number; height: number },
  theme: (typeof THEMES)[number],
): Promise<string[]> {
  const folder = `${size.width}x${size.height}-${theme}`;
  const phone = size.width < 600;
  const problems: string[] = [];
  // A player of its own: runs side by side on one account would sync their saves into each other's pictures.
  const storageState = await signIn(browser, tools.backend, player);
  mkdirSync(join(SHOTS, folder), { recursive: true });
  for (const as of ['guest', 'player'] as const) {
    const mine = wanted.filter((screen) => screen.as === as);
    if (mine.length === 0) continue;
    const context = await browser.newContext({
      viewport: size,
      deviceScaleFactor: phone ? 2 : 1,
      isMobile: phone,
      hasTouch: phone,
      colorScheme: theme,
      locale: 'vi-VN',
      ignoreHTTPSErrors: true,
      ...(as === 'player' ? { storageState } : {}),
    });
    for (const screen of mine) {
      // A page of its own per screen: the address alone would not reload a page that differs only in its fragment.
      const page = await context.newPage();
      try {
        await screen.open(page, tools);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(SETTLE_MS);
      } catch (error) {
        problems.push(`${folder}/${screen.name}: ${String(error).split('\n')[0]}`);
      }
      // Taken after a failure too: the picture shows what was there instead.
      await page.screenshot({ path: join(SHOTS, folder, `${screen.name}.png`) });
      await page.close();
    }
    await context.close();
  }
  return problems;
}

async function takeShots(stack: Stack, backend: Backend, browser: Browser, names: readonly string[]): Promise<boolean> {
  const wanted = names.length > 0 ? screens.filter((screen) => names.includes(screen.name)) : screens;
  // A whole run replaces the last one, so no picture of a screen that is gone stays behind.
  if (names.length === 0) rmSync(SHOTS, { recursive: true, force: true });
  const jobs = SIZES.flatMap((size) => THEMES.map((theme) => ({ size, theme }))).map((job, i) => ({
    ...job,
    player: `${PLAYER}${i + 1}`,
  }));
  const problems: string[] = [];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const tools = { backend, play: stack.play };
        problems.push(...(await shoot(browser, tools, job.player, wanted, job.size, job.theme)));
      }
    }),
  );
  for (const problem of problems) console.error(`lab: ${problem}`);
  const count = wanted.length * SIZES.length * THEMES.length;
  console.log(`lab: ${count} pictures of ${wanted.length} screens in ${SHOTS}`);
  return problems.length === 0;
}

/**
 * Resolves when the lab is asked to stop. Killed outright it cleans nothing up itself: Testcontainers' own reaper
 * removes the containers within seconds, and the API's guard stops the API (stack.ts).
 */
function stopped(): Promise<string> {
  return new Promise((done) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => done(signal));
  });
}

/** Every address of the stack, for a script or an agent. */
function printAddresses(stack: Stack): void {
  console.log(`lab: the app       ${stack.play}/play/ (a self-signed certificate)`);
  console.log(`lab: the entry     ${stack.play}/`);
  for (const [id, origin] of Object.entries(stack.games)) console.log(`lab: ${id.padEnd(13)} ${origin}/`);
  console.log(`lab: the database  ${stack.databaseUrl}`);
  console.log(`lab: signed in as ${PLAYER} in ${LAB_FILE}; stop with Ctrl+C or: kill ${process.pid}`);
}

async function stayUp(stack: Stack, backend: Backend, browser: Browser): Promise<State> {
  const storageState = await signIn(browser, backend, PLAYER);
  await browser.close();
  const lab = { pid: process.pid, play: `${stack.play}/play/`, games: stack.games, databaseUrl: stack.databaseUrl };
  mkdirSync(dirname(LAB_FILE), { recursive: true });
  // The player's session is in it: a throwaway stack's, but nobody else's business.
  writeFileSync(LAB_FILE, `${JSON.stringify({ ...lab, storageState }, null, 2)}\n`, { mode: 0o600 });
  return storageState;
}

/** One fixed port, so a forwarded one stays the same from run to run. 7600 is uat's (scripts/uat.ts). */
async function openFront(): Promise<Front> {
  const port = Number(process.env.TOHE_LAB_PORT ?? 7650);
  try {
    return await startFront(port);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    console.error(`lab: port ${port} is taken, perhaps by another "pnpm lab open"; stop it, or set TOHE_LAB_PORT`);
    process.exit(1);
  }
}

/** A page and a small server of the game's own (games/hex-defense/tools/studio.ts). Resolves when it has stopped. */
function runStudio(): Promise<number> {
  const studio = spawn('pnpm', ['--filter', '@toheplay/game-hex-defense', 'studio'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  void stopped().then((why) => studio.kill(why as NodeJS.Signals));
  return new Promise((done) => {
    studio.once('exit', (code) => done(code ?? 0));
    studio.once('error', (error) => {
      console.error(`lab: ${error.message}`);
      done(1);
    });
  });
}

const [command, ...names] = process.argv.slice(2);
if (command !== undefined && command !== 'shots' && command !== 'open' && command !== 'studio') {
  console.error('usage: pnpm lab [open | shots [screen...] | studio]');
  process.exit(2);
}
if (command === 'studio') process.exit(await runStudio());
const unknown = names.filter((name) => !screens.some((screen) => screen.name === name));
if (unknown.length > 0) {
  console.error(`lab: no screen ${unknown.join(', ')}; there are ${screens.map((screen) => screen.name).join(', ')}`);
  process.exit(2);
}

const stop = stopped();
let asked: string | undefined;
void stop.then((why) => {
  asked = why;
});
const front = command === 'open' ? await openFront() : undefined;
const stack = await startStack('players', front?.shown);
publishStack(stack);
const { backend, close } = openBackend();
let browser: Browser | undefined;
try {
  // Asked to stop while the stack was starting: nothing more to do.
  if (asked === undefined) {
    browser = await chromium.launch({ args: CHROMIUM_ARGS, handleSIGINT: false, handleSIGTERM: false });
    if (command === 'shots') {
      const why = await Promise.race([takeShots(stack, backend, browser, names), stop]);
      if (why !== true) process.exitCode = 1;
    } else {
      const state = await stayUp(stack, backend, browser);
      if (front) {
        front.open(stack, state);
        console.log(`\nlab: open this in Chrome or Edge, signed in as ${PLAYER}:\n\n    ${front.link}\n`);
        console.log('lab: stop with Ctrl+C');
      } else {
        printAddresses(stack);
      }
      console.log(`lab: stopping (${await stop})`);
    }
  }
} finally {
  await browser?.close();
  await front?.close();
  await close();
  await stack.close();
  // Only this run's file: another `pnpm lab` in this checkout may have written its own since.
  try {
    if ((JSON.parse(readFileSync(LAB_FILE, 'utf8')) as { pid: number }).pid === process.pid) rmSync(LAB_FILE);
  } catch {
    // None was written.
  }
}
