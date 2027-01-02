// Every screen of the app, for `pnpm lab shots` (packet local-loop, L2). This is the one list: a new page or a new state
// worth seeing adds its lines here. Every game as it opens is there by itself, under its id, and so is each of its
// scenes, as `<id>-<scene>`. A screen opens itself from any page, waits until it is ready to be looked at, and changes
// nothing another screen depends on: each run of the list has a browser context of its own.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { gameFolders, savesAt } from '../../../scripts/games.ts';
import { hearGame } from '../dev/player/browser.ts';
import { whyNotGiven } from '../dev/player/scenes.ts';
import { repoRoot } from './stack.ts';
import { type Backend, deleteDeviceRecord, deviceProfile, expect, seedSave, url } from './support.ts';

export interface Tools {
  readonly backend: Backend;
  /** The players' origin. */
  readonly play: string;
}

export interface Screen {
  /** The picture's file name: `<name>.png`. */
  readonly name: string;
  /** A scene of this game: taken when the game is asked for by its name, and not with all the others. */
  readonly sceneOf?: string;
  /** Who looks at it: the lab's player, or somebody this browser does not know. */
  readonly as: 'player' | 'guest';
  open(page: Page, tools: Tools): Promise<void>;
}

/** Opens a game from its own address and waits for `ready` inside its frame. */
async function openGame(page: Page, id: string, ready: string) {
  await page.goto(url(id));
  const game = page.frameLocator('iframe.game-frame');
  await expect(game.locator(ready)).toBeVisible({ timeout: 15_000 });
  return game;
}

/** Every game as it opens: it is ready when the element that makes it save is there. */
const games: readonly Screen[] = gameFolders(repoRoot).map((id) => ({
  name: id,
  as: 'player',
  open: async (page) => void (await openGame(page, id, savesAt(repoRoot, join('games', id)) ?? 'body > *')),
}));

/** Where a game goes on from a save of games/<id>/scenes/: in the middle, or one move before its end. */
const scenes: readonly Screen[] = gameFolders(repoRoot).flatMap((id) => {
  const folder = join(repoRoot, 'games', id, 'scenes');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).map(
    (file): Screen => ({
      name: `${id}-${file.replace('.json', '')}`,
      sceneOf: id,
      as: 'player',
      open: async (page, { backend }) => {
        await hearGame(page);
        await page.goto(url(''));
        const profile = await expect
          .poll(() => deviceProfile(page))
          .toBeDefined()
          .then(() => deviceProfile(page));
        if (!profile) throw new Error('nobody is signed in');
        const save: unknown = JSON.parse(readFileSync(join(folder, file), 'utf8'));
        await backend.query('delete from tohe_saves.saves where profile_id = $1 and game_id = $2', [profile.id, id]);
        await seedSave(backend, profile.id, id, save);
        await deleteDeviceRecord(page, profile.id, id);
        await page.goto(url(id));
        // Not at the element that makes it save: a game may greet who comes back with its title.
        const inGame = page.frameLocator('iframe.game-frame').locator('html');
        const heard = () =>
          inGame.evaluate(() => {
            const { toheGiven, toheIsReady } = globalThis as { toheGiven?: { save: unknown }; toheIsReady?: boolean };
            return { given: toheGiven?.save, isReady: toheIsReady === true };
          });
        await expect.poll(async () => (await heard()).isReady, { timeout: 60_000 }).toBe(true);
        const { given } = await heard();
        const missed = whyNotGiven(given, save);
        if (missed) throw new Error(missed);
      },
    }),
  );
});

export const screens: readonly Screen[] = [
  ...games,
  ...scenes,
  {
    name: 'entry',
    as: 'guest',
    open: async (page, { play }) => {
      await page.goto(`${play}/`);
      await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    },
  },
  {
    name: 'join',
    as: 'guest',
    open: async (page) => {
      await page.goto(url('join'));
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    },
  },
  {
    name: 'join-invited',
    as: 'guest',
    open: async (page, { backend }) => {
      const invite = await backend.owner.createInvite({ label: 'lab' });
      await page.goto(url(`join#invite=${invite.code.replaceAll('-', '')}`));
      await page.getByLabel('Name', { exact: true }).fill('nguoimoi');
      await expect(page.getByText('This name is free.')).toBeVisible();
    },
  },
  {
    name: 'shelf',
    as: 'player',
    open: async (page) => {
      await page.goto(url(''));
      await expect(page.locator('.stage-play')).toBeVisible();
    },
  },
  {
    // The stage holds the last game played, whichever the build lists first.
    name: 'shelf-played',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'tap-merge', '#play');
      await game.locator('#play').click();
      await page.goto(url(''));
      await expect(page.getByRole('link', { name: 'Continue Tap Merge' })).toBeVisible();
    },
  },
  {
    name: 'me',
    as: 'player',
    open: async (page) => {
      await page.goto(url('me'));
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    },
  },
  {
    name: 'invite',
    as: 'player',
    open: async (page) => {
      await page.goto(url('invite'));
      await page.getByRole('button', { name: 'Make a link' }).click();
      await expect(page.getByLabel('Invite link')).toBeVisible();
    },
  },
  {
    name: 'invite-new-people',
    as: 'player',
    open: async (page, { backend }) => {
      await page.goto(url('invite'));
      await backend.owner.setCanInvite((await deviceProfile(page))?.username ?? '', true);
      await page.reload();
      await page.getByLabel('New people it lets in').fill('5');
      await expect(page.getByRole('button', { name: 'Make a link' })).toBeEnabled();
    },
  },
  {
    name: 'not-found',
    as: 'player',
    open: async (page) => {
      await page.goto(url('khong/co'));
      await expect(page.getByRole('heading', { name: 'There is no such page.' })).toBeVisible();
    },
  },
  {
    name: 'tap-merge-invite',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'tap-merge', '#play');
      await game.getByRole('button', { name: 'Invite a friend' }).click();
      await page.getByRole('button', { name: 'Make a link' }).click();
      await expect(page.getByLabel('Invite link')).toBeVisible();
    },
  },
  {
    name: 'tap-merge-board',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'tap-merge', '#play');
      await game.locator('#play').click();
      await expect(game.locator('#board')).toBeVisible();
    },
  },
  {
    name: 'tap-merge-options',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'tap-merge', '#play');
      await game.locator('#play').click();
      await game.locator('#options').click();
      await expect(game.getByRole('dialog')).toBeVisible();
    },
  },
  ...(
    [
      ['tap-merge-ways', ['Way of playing']],
      ['tap-merge-levels', ['Way of playing', 'Choose a level']],
      ['tap-merge-level', ['Way of playing', 'Choose a level', /^Chapter 1, level 3,/]],
      ['tap-merge-calendar', ['Way of playing', 'Calendar']],
      ['tap-merge-notebook', ['Block notebook']],
    ] as const
  ).map(
    ([name, path]): Screen => ({
      name,
      as: 'player',
      open: async (page) => {
        const game = await openGame(page, 'tap-merge', '#play');
        for (const step of path) await game.getByRole('button', { name: step }).click();
        await expect(game.getByRole('dialog')).toBeVisible();
      },
    }),
  ),
  {
    name: 'tap-merge-colours',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'tap-merge', '#play');
      await game.getByRole('button', { name: 'Options' }).click();
      await game.getByRole('button', { name: 'Block colours' }).click();
      await expect(game.getByRole('radio')).toHaveCount(5);
    },
  },
  {
    name: 'hex-defense-title',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'hex-defense', '#pause');
      await game.locator('#pause').click();
      await game.locator('#islands').click();
      await game.locator('#back').click({ timeout: 15_000 });
      await expect(game.locator('#go')).toBeVisible({ timeout: 15_000 });
    },
  },
  {
    name: 'hex-defense-build',
    as: 'player',
    open: async (page) => {
      const game = await openGame(page, 'hex-defense', '#board');
      await game.locator('#board').press('ArrowRight');
      await expect(game.getByRole('button', { name: /^Bow/ })).toBeVisible();
    },
  },
  ...(
    [
      ['pause', ['Pause'], 'Leave'],
      ['settings', ['Pause', 'Settings'], 'Language: English'],
    ] as const
  ).map(
    ([name, path, last]): Screen => ({
      name: `hex-defense-${name}`,
      as: 'player',
      open: async (page) => {
        const game = await openGame(page, 'hex-defense', '#board');
        for (const step of path) await game.getByRole('button', { name: step }).click();
        await expect(game.getByRole('button', { name: last })).toBeVisible();
      },
    }),
  ),
];
