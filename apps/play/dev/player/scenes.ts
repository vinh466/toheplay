// Scenes (packet dev-form, V9): where in a game to begin, as the save of that moment, `games/<id>/scenes/<name>.json`. The
// platform keeps every game's save, so every game can have them and none has to do anything for it.
//
// A game may drop a save, as Thủ Thành does when its rules have changed. Only its own reader knows whether it would, so
// `dev/scenes/<id>.ts` asks that reader, for a game that has such a file.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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

const JUDGE = join(import.meta.dirname, '../scenes/taken.ts');

/** Why the game would not go on from this scene; `undefined` when it does, and a remark when nobody can tell. */
export function whyNotTaken(at: SceneAt): Promise<{ why?: string; remark?: string }> {
  if (!isKnown(at.game)) return Promise.resolve({ remark: 'whether the game took it up is not known: see' });
  return new Promise((done) => {
    execFile(
      process.execPath,
      [JUDGE, at.game, sceneFile(at)],
      { cwd: at.root, encoding: 'utf8' },
      (error, stdout, stderr) => {
        const said = stdout.trim();
        if (said) done({ why: said });
        else if (error)
          done({ remark: `whether the game took it up could not be found out: ${readable(stderr, at.root)}` });
        else done({});
      },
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
