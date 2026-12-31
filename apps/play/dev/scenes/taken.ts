// Prints why a game would not go on from a scene, or nothing. The agent's player asks it in a process of its own, for the
// rules may have changed since that player began (player/scenes.ts).
//
//   node apps/play/dev/scenes/taken.ts <game> <file>
import { readFileSync } from 'node:fs';
import { scenesOf } from './of.ts';

const [game = '', file = ''] = process.argv.slice(2);
const why = (await scenesOf(game)).whyNot(JSON.parse(readFileSync(file, 'utf8')));
if (why) console.log(`${why}. Make the scenes anew: node apps/play/dev/scenes/make.ts ${game}`);
