// Plays the known games and draws the sketches in Chromium and in WebKit: node test/engines.ts. Two phones in one room
// each play for themselves, so an engine that counts differently would tear them apart; and a map drawn in the Studio is
// the map of the command line. Node is checked by known.test.ts and sketch.test.ts. It also opens a level and leaves it
// again, ten times, and counts what stays on the graphics card, which only a browser has.
// `pnpm conformance` runs this, on every pull request.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium, webkit } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import { BAKED } from '../tools/bake.ts';
import type * as Everywhere from './everywhere.ts';
import known from './known.json' with { type: 'json' };
import { complaintsOf } from './page.ts';
import { sketches } from './sketches.ts';

const result = (await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: fileURLToPath(new URL('./everywhere.ts', import.meta.url)), formats: ['iife'], name: 'everywhere' },
  },
})) as Rolldown.RolldownOutput[];
const code = result[0]?.output[0].code;
if (!code) throw new Error('what runs everywhere did not build');
const files = sketches();
if (files.length === 0) throw new Error('no sketches');
const models = readFileSync(BAKED).toString('base64');

await Promise.all(
  [chromium, webkit].map(async (engine) => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      const complaints = complaintsOf(page);
      await page.addScriptTag({ content: code });
      const { played, drawn, leavings } = await page.evaluate(
        async ({ drafts, models }) => {
          const { playKnown, drawSketch, openAndLeave, openAndLeaveHud } = (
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
        const { shaders, left, open } = leaving;
        const isClean =
          shaders.every((made) => made === 'MeshDepthMaterial') &&
          left.length === 10 &&
          left.every((held) => isDeepStrictEqual(held, { ...own, Program: shaders.length }));
        const sums = `${count(open)} things while open, ${count(left.at(-1) ?? {})} after`;
        console.log(`${name}: ${isClean ? 'nothing left' : 'SOMETHING LEFT'} on the graphics card by ${what}, ${sums}`);
        if (!isClean) console.error(JSON.stringify(leaving, null, 2));
        clean &&= isClean;
      }
      if (complaints.length > 0) console.error(`${name}: the page complains\n${complaints.join('\n')}`);
      if (same && others.length === 0 && clean && complaints.length === 0) return;
      if (!same) console.error(JSON.stringify({ known, played }, null, 2));
      if (others.length > 0) console.error(others.map((file) => file.name).join(', '));
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }),
);
