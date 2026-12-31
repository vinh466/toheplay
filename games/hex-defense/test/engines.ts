// Plays the known games and draws the sketches in Chromium and in WebKit: node test/engines.ts. Two phones in one room
// each play for themselves, so an engine that counts differently would tear them apart; and a map drawn in the Studio is
// the map of the command line. Node is checked by known.test.ts and sketch.test.ts. It also opens a level and leaves it
// again, ten times, and counts what stays on the graphics card, which only a browser has. And it reads off the glass that
// by night a lit road is brighter than a dark one.
// `pnpm conformance` runs this, on every pull request.

import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { chromium, webkit } from '@playwright/test';
import { BAKED } from '../tools/bake.ts';
import { oneFile } from '../tools/one-file.ts';
import type * as Everywhere from './everywhere.ts';
import known from './known.json' with { type: 'json' };
import { complaintsOf } from './page.ts';
import { sketches } from './sketches.ts';

const { script: code } = await oneFile('../test/everywhere.ts', 'everywhere');
const files = sketches();
if (files.length === 0) throw new Error('no sketches');
const models = readFileSync(BAKED).toString('base64');
/** The darkest place of a lit road beside the brightest of a dark one, at least. */
const LEAST_LIT = 1.6;

await Promise.all(
  [chromium, webkit].map(async (engine) => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      const complaints = complaintsOf(page);
      await page.addScriptTag({ content: code });
      const { played, drawn, leavings, heard, effects, nights } = await page.evaluate(
        async ({ drafts, models }) => {
          const { playKnown, drawSketch, openAndLeave, openAndLeaveHud, hearLoops, hearEffects, lookAtNight } = (
            globalThis as unknown as { everywhere: typeof Everywhere }
          ).everywhere;
          const drawings = drafts.map((draft) => drawSketch(draft).drawn);
          return {
            played: playKnown(),
            drawn: drawings.map((one) => {
              if (!one) return undefined;
              const { spots: _spots, roads: _roads, ...map } = one;
              return map;
            }),
            heard: await hearLoops(),
            effects: await hearEffects(),
            nights: await lookAtNight(models),
            leavings: { 'ten levels': await openAndLeave(10, models), 'ten HUDs': await openAndLeaveHud(10, models) },
          };
        },
        { drafts: files.map(({ draft }) => draft), models },
      );
      const others = files.filter(({ map }, i) => !isDeepStrictEqual(drawn[i], map));
      const same = isDeepStrictEqual(played, known);
      const name = `${engine.name()} ${browser.version()}`;
      console.log(`${name}: ${same ? 'the same games' : 'OTHER GAMES'}`);
      console.log(`${name}: ${others.length > 0 ? 'OTHER MAPS' : `the same ${files.length} maps`}`);
      const own = { Buffer: 0, Texture: 0, Framebuffer: 0, Renderbuffer: 0, Shader: 0, VertexArray: 0 };
      const count = (held: object) => Object.values(held).reduce((sum: number, n: number) => sum + n, 0);
      let clean = true;
      for (const [what, leaving] of Object.entries(leavings)) {
        // All but the shaders of shadows, which are the renderer's own and outlive a level.
        const { shaders, left, open, listeners = 0 } = leaving;
        const isClean =
          listeners === 0 &&
          shaders.every((made) => made === 'MeshDepthMaterial') &&
          left.length === 10 &&
          left.every((held) => isDeepStrictEqual(held, { ...own, Program: shaders.length }));
        const sums = `${count(open)} things while open, ${count(left.at(-1) ?? {})} after`;
        console.log(
          `${name}: ${isClean ? 'nothing left' : 'SOMETHING LEFT'} on the graphics card or the page by ${what}, ${sums}`,
        );
        if (!isClean) console.error(JSON.stringify(leaving, null, 2));
        clean &&= isClean;
      }
      // A quarter of its loudness for a tenth of a second is what packing does; a jump is as loud as the music itself.
      const goesRound = heard.every(({ apart, isWhole, loudness }) => isWhole && apart < 0.25 && loudness > 0.02);
      const how = heard.map(({ hour, apart }) => `${hour} ${apart.toFixed(2)}`).join(', ');
      console.log(`${name}: ${goesRound ? 'the music goes round' : 'THE MUSIC JUMPS'}, ${how}`);
      if (!goesRound) console.error(JSON.stringify(heard));
      const isThere = effects.wrong.length === 0 && effects.latest < 0.08;
      const late = `at most ${Math.round(effects.latest * 1000)} ms late`;
      console.log(`${name}: ${isThere ? 'every sound is in its place' : 'SOUNDS ARE NOT IN THEIR PLACE'}, ${late}`);
      if (!isThere) console.error(effects.wrong.join(', '));
      const ratios = nights.map(({ lit, dark }) => (Math.min(...lit) + 0.05) / (Math.max(...dark) + 0.05));
      const isSeen = ratios.every((ratio) => ratio >= LEAST_LIT);
      const brighter = nights.map(({ season }, i) => `${season} ${ratios[i]?.toFixed(2)}`).join(', ');
      console.log(
        `${name}: ${isSeen ? 'a lit road is seen' : 'LIT ROADS LOOK DARK'} by night, brighter by ${brighter} to 1`,
      );
      if (complaints.length > 0) console.error(`${name}: the page complains\n${complaints.join('\n')}`);
      if (same && others.length === 0 && clean && goesRound && isThere && isSeen && complaints.length === 0) return;
      if (!same) console.error(JSON.stringify({ known, played }, null, 2));
      if (others.length > 0) console.error(others.map((file) => file.name).join(', '));
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }),
);
