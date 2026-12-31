// Makes the scenes of a game anew, for a change of its rules makes the old ones useless:
//
//   node apps/play/dev/scenes/make.ts <game>
import { repoRoot } from '../place.ts';
import { writeScene } from '../player/scenes.ts';
import { scenesOf } from './of.ts';

const [game = ''] = process.argv.slice(2);
const { MOMENTS } = await scenesOf(game);
for (const [scene, make] of Object.entries(MOMENTS))
  console.log(await writeScene({ root: repoRoot, game, scene }, make()));
