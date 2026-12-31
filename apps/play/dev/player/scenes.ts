// Scenes (packet dev-form, V9): where in a game to begin, as the save of that moment, `games/<id>/scenes/<name>.json`. The
// platform keeps every game's save, so every game can have them and none has to do anything for it.
//
// A game may drop a save, as Hex Defense does when its rules have changed. Only its own reader knows whether it would, so
// `dev/scenes/<id>.ts` asks that reader, for a game that has such a file.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ask } from '../ask.ts';
import { readable, run } from '../build.ts';
import { isKnown } from '../scenes/of.ts';

export interface SceneAt {
  readonly root: string;
  readonly game: string;
  readonly scene: string;
}

export const sceneFile = ({ root, game, scene }: SceneAt): string =>
  join(root, 'games', game, 'scenes', `${scene}.json`);

export function readScene(at: SceneAt): unknown {
  const file = sceneFile(at);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const folder = dirname(file);
  const there = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')) : [];
  const names = there.map((name) => name.replace(/\.json$/, '')).join(', ');
  throw new Error(
    `no scene ${at.game}/${at.scene}; ${names ? `there are: ${names}` : 'the game has none yet: keep one'}`,
  );
}

/** Written as Biome wants it, for it is a file of the repository. */
export async function writeScene(at: SceneAt, save: unknown): Promise<string> {
  const file = sceneFile(at);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(save)}\n`);
  await run(join(at.root, 'node_modules/.bin/biome'), ['format', '--write', file], { cwd: at.root, root: at.root });
  return file;
}

/**
 * Why a game that was opened did not begin at the scene: the hub waits a while for the server's save and then begins
 * without it (session.ts, PULL_BEFORE_INIT_MS), and says so to nobody. `given`: what it gave the game.
 */
export function whyNotGiven(given: unknown, save: unknown): string | undefined {
  // The server keeps no order of names.
  if (isDeepStrictEqual(given, save)) return undefined;
  if (given === undefined)
    return (
      'nobody heard the hub give the game its save. It begins a game anew when the save comes late: give the step ' +
      'again. If it stays so, player/browser.ts does not hear the hub any more'
    );
  const what = given === null ? 'no save' : 'another save';
  return `the hub began the game with ${what}, not with this scene: the server was too slow for it. Give the step again`;
}

const JUDGE = join(import.meta.dirname, '../scenes/taken.ts');

/** Why the game would not go on from this scene; `undefined` when it does, or when only the game knows. */
export function whyNotTaken(at: SceneAt): Promise<string | undefined> {
  if (!isKnown(at.game)) return Promise.resolve(undefined);
  return new Promise((done) => {
    const args = [JUDGE, at.game, sceneFile(at)];
    execFile(process.execPath, args, { cwd: at.root, encoding: 'utf8' }, (error, stdout, stderr) =>
      done(stdout.trim() || (error ? `it could not be asked: ${readable(stderr, at.root)}` : undefined)),
    );
  });
}

/** Someone else may push between our look and our push: then once more. */
const TRIES = 3;

/**
 * Gives the player this save on the server, as another device of theirs would (save sync §3 and §4). A device that has
 * no save of its own yet then begins the game from it.
 */
export async function giveSave(play: string, cookie: string, profileId: string, game: string, save: unknown) {
  const saves = `${play}/api/saves/${profileId}`;
  for (let i = 1; ; i++) {
    const listed = await ask(saves, { cookie });
    if (listed.status !== 200) throw new Error(`the player's saves: ${listed.status} ${listed.body}`);
    const { saves: all } = JSON.parse(listed.body) as { saves: { gameId: string; revision: number }[] };
    const baseRevision = all.find(({ gameId }) => gameId === game)?.revision ?? null;
    const pushed = await ask(`${saves}/${game}`, { cookie, json: { baseRevision, data: save } });
    if (pushed.status === 200) return;
    if (pushed.status !== 409 || i === TRIES) throw new Error(`the save is refused: ${pushed.status} ${pushed.body}`);
  }
}
