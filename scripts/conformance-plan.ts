// What `pnpm conformance` decides before it runs anything: which games it checks, and whether the kit's self-test is
// due. Kept apart from scripts/conformance.ts, which runs when it is loaded. Tests: scripts/conformance-plan.test.ts.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gamesIn } from './games.ts';

/**
 * What the self-test's answer depends on: the kit, what it checks against, and the game it breaks, with what that game
 * is built from.
 */
export const SELF_TEST_PATHS = [
  'packages/game-kit',
  'packages/contract',
  'packages/game-sdk',
  'packages/game-ui',
  'packages/rules',
  'packages/ui',
  'games/hello',
  'pnpm-lock.yaml',
];

/** Every game of the repository (games.ts), and whether its build is there. */
export function repositoryGames(root: string): { readonly id: string; readonly built: boolean }[] {
  return gamesIn(root).map(({ id }) => ({ id, built: existsSync(join(root, 'games', id, 'dist/game.json')) }));
}

/** The games to check, the `named` ones or all. A game with no build is an error: skipped, it would look checked. */
export function gamesToCheck(root: string, named: readonly string[]): string[] {
  const games = repositoryGames(root);
  const wanted = named.length > 0 ? named : games.map((game) => game.id);
  for (const id of wanted) {
    const game = games.find((candidate) => candidate.id === id);
    if (!game) throw new Error(`there is no game games/${id}`);
    if (!game.built) throw new Error(`games/${id} has no dist/game.json: build it first (pnpm build)`);
  }
  return [...wanted];
}

/**
 * The element the kit taps to make a game save, `toheplay.savesAt` of its package.json; a variant has its game's. The
 * kit taps it three times in a row, so it stays there and takes a touch whatever the first one did.
 */
export function savesAt(root: string, folder: string): string | undefined {
  const own = JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8')) as {
    toheplay?: { savesAt?: string };
  };
  const { capabilities } = JSON.parse(readFileSync(join(root, folder, 'game.json'), 'utf8')) as {
    capabilities?: readonly string[];
  };
  const selector = own.toheplay?.savesAt;
  if (!selector && capabilities?.includes('save')) {
    throw new Error(
      `${folder} saves, and nothing says how: give its package.json "toheplay": { "savesAt": "#<id>" }, an element ` +
        'that makes it save when it is tapped, and can be tapped three times in a row',
    );
  }
  return selector;
}

export interface Build {
  readonly id: string;
  /** From the root. */
  readonly dist: string;
  readonly savesAt: string | undefined;
}

/**
 * The builds to check for one game, as paths from the root: its own, and each variant of it that only tests use
 * (`games/<id>/variants/<name>/`, such as the hello that holds the whole screen). A variant with no build is an error.
 */
export function gameBuilds(root: string, id: string): Build[] {
  const variants = join('games', id, 'variants');
  const names = existsSync(join(root, variants)) ? readdirSync(join(root, variants)).sort() : [];
  const selector = savesAt(root, join('games', id));
  return [
    { id, dist: join('games', id, 'dist'), savesAt: selector },
    ...names.map((name) => {
      const dist = join(variants, name, 'dist');
      const manifest = join(root, dist, 'game.json');
      if (!existsSync(manifest)) throw new Error(`${dist} has no game.json: build it first (pnpm build)`);
      return { id: (JSON.parse(readFileSync(manifest, 'utf8')) as { id: string }).id, dist, savesAt: selector };
    }),
  ];
}

/** What `pnpm new-game` copies (scripts/new-game.ts): checked as a game, so that a new one begins green. */
export const TEMPLATE = 'templates/game';

export function templateBuild(root: string): Build {
  const dist = join(TEMPLATE, 'dist');
  if (!existsSync(join(root, dist, 'game.json')))
    throw new Error(`${dist} has no game.json: build it first (pnpm build)`);
  return { id: 'template', dist, savesAt: savesAt(root, TEMPLATE) };
}

/** What `pnpm conformance` runs, in this order. */
export const PARTS = ['self-test', 'games', 'engines'] as const;
export type Part = (typeof PARTS)[number];

export interface Request {
  readonly parts: readonly Part[];
  /** The self-test runs whatever changed. */
  readonly forced: boolean;
  /** Only these games; none for all. */
  readonly named: readonly string[];
}

/** Reads the arguments before `--`. */
export function readRequest(args: readonly string[]): Request {
  const at = args.indexOf('--part');
  const part = at < 0 ? undefined : PARTS.find((one) => one === args[at + 1]);
  if (at >= 0 && !part) throw new Error(`--part takes one of ${PARTS.join(', ')}`);
  const rest = at < 0 ? args : [...args.slice(0, at), ...args.slice(at + 2)];
  const named = rest.filter((arg) => arg !== '--self-test');
  const unknown = named.find((arg) => arg.startsWith('-'));
  if (unknown) throw new Error(`unknown option ${unknown}`);
  return {
    parts: part ? [part] : PARTS,
    forced: rest.includes('--self-test') || part === 'self-test',
    named,
  };
}

/** The lines a git command prints, or `undefined` when it fails. */
export type Git = (...args: string[]) => string[] | undefined;

/** Why the self-test runs, or `undefined` when nothing it depends on changed since `origin/main`. */
export function selfTestReason(ci: boolean, git: Git): string | undefined {
  if (ci) return 'CI always runs it';
  const base = git('merge-base', 'HEAD', 'origin/main')?.[0];
  if (!base) return 'git found no common commit with origin/main';
  const changed = git('diff', '--name-only', base, '--', ...SELF_TEST_PATHS);
  const added = git('ls-files', '--others', '--exclude-standard', '--', ...SELF_TEST_PATHS);
  if (!changed || !added) return 'git could not list the changes';
  const first = [...changed, ...added][0];
  return first ? `${first} changed` : undefined;
}
