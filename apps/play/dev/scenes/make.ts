// Makes the scenes of a game anew, for a change of its rules makes the old ones useless; or those that begin with a word,
// such as the name of a level that changed:
//
//   node apps/play/dev/scenes/make.ts <game> [<word>]
import { repoRoot } from '../place.ts';
import { writeScene } from '../player/scenes.ts';
import { scenesOf } from './of.ts';

const [game = '', word = ''] = process.argv.slice(2);
const { MOMENTS } = await scenesOf(game);
for (const [scene, make] of Object.entries(MOMENTS).filter(([name]) => name.startsWith(word)))
  console.log(await writeScene({ root: repoRoot, game, scene }, make()));
