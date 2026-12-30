// What it costs a phone to count (packet td-numbers): the script of a picture with twelve new numbers over the enemies,
// and of one refresh of the open list, on a processor six times slower: node test/costing.ts. It fails when the page
// complains. Times are written down and never fail here: they say something only on a quiet machine.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { BAKED } from '../tools/bake.ts';
import { oneFile } from '../tools/one-file.ts';
import type * as Numbering from './numbering.ts';
import { complaintsOf } from './page.ts';
import { sketches } from './sketches.ts';

const SLOWER = 6;
const LETTERS = new URL('../client/ui/letters/nunito-latin-800-normal.woff2', import.meta.url);

const { script } = await oneFile('../test/numbering.ts', 'numbering');
const [first] = sketches();
if (!first) throw new Error('no land');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const complaints = complaintsOf(page);
  await page.addScriptTag({ content: script });
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: SLOWER });
  const order: Numbering.Scenery = {
    ...{ map: first.map, season: 'green', hour: 'day', width: 360, height: 640, dots: 1, cell: 54, how: 'each' },
    ...{ models: readFileSync(BAKED).toString('base64'), letters: readFileSync(LETTERS).toString('base64') },
    ...{ towers: 20, wave: 9, after: 300 },
  };
  const { plain, told, counted, refresh, drawn, asked } = await page.evaluate(
    (asked) => (globalThis as unknown as { numbering: typeof Numbering }).numbering.cost(asked),
    order,
  );
  const ms = (time: number) => `${time.toFixed(2)} ms`;
  console.log(`CPU × ${SLOWER}, the middle of many pictures; budget 1 ms for 12 numbers, 10 ms for the list`);
  console.log(`12 new numbers: ${ms(told)} to hear them; a picture ${ms(plain)} without, ${ms(counted)} with them`);
  console.log(`the open list, 20 towers: ${ms(refresh)} a refresh, ${drawn} pictures for ${asked} half seconds`);
  if (complaints.length > 0) throw new Error(complaints.join('\n'));
} finally {
  await browser.close();
}
