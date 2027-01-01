// Takes the hub's pictures of the game (`poster` and `cover` in game.json) from the game as it is, by night with lamps:
// `node tools/pictures.ts`, after its look has changed. No words and no buttons: the hub lays its own over them.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { painter } from './painter.ts';
import type * as Page from './pictures-page.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** Two roads meet, and the lamps light the place where they do. */
const FIGHT = {
  level: 'nga-ba',
  wave: 8,
  walk: 420,
  fire: 50,
  towers: [
    [1, 12, 'arrow', 3],
    [3, 12, 'frost', 3],
    [1, 11, 'lamp', 3],
    [3, 11, 'cannon', 3],
    [4, 12, 'lamp', 2],
    [0, 13, 'cannon', 2],
    [1, 13, 'arrow', 3],
    [2, 14, 'arrow', 2],
    [5, 13, 'arrow', 3],
    [3, 14, 'cannon', 3, 'great'],
    [0, 15, 'frost', 2],
    [5, 11, 'arrow', 2],
    [4, 11, 'arrow', 3, 'owl'],
  ],
} as const satisfies Partial<Page.Moment>;

const { paint, close } = await painter();
try {
  const take = async (file: string, moment: Page.Moment) => {
    const picture = await paint(moment);
    writeFileSync(at(file), picture);
    console.log(at(file), Math.round(picture.length / 1024), 'kB');
  };
  const [poster, cover] = process.argv.slice(2);
  // The hub cuts a strip off at both sides of the upright one, and lays the name over its lower third.
  await take(poster ?? 'client/poster.webp', { ...FIGHT, width: 1000, height: 1300, x: 15.5, z: 20, cell: 134 });
  await take(cover ?? 'client/cover.webp', { ...FIGHT, width: 1600, height: 900, x: 13, z: 19, cell: 156 });
} finally {
  await close();
}
