// Plays the known games and draws the sketches in Chromium and in WebKit: node test/engines.ts. Two phones in one room
// each play for themselves, so an engine that counts differently would tear them apart; and a map drawn in the Studio is
// the map of the command line. Node is checked by known.test.ts and sketch.test.ts.
// `pnpm conformance` runs this, on every pull request.

import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium, webkit } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import type * as Everywhere from './everywhere.ts';
import known from './known.json' with { type: 'json' };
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

await Promise.all(
  [chromium, webkit].map(async (engine) => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      await page.addScriptTag({ content: code });
      const { played, drawn } = await page.evaluate(
        (drafts) => {
          const { playKnown, drawSketch } = (globalThis as unknown as { everywhere: typeof Everywhere }).everywhere;
          const drawings = drafts.map((draft) => drawSketch(draft).drawn);
          return { played: playKnown(), drawn: drawings.map((one) => one && { land: one.land, gates: one.gates }) };
        },
        files.map(({ draft }) => draft),
      );
      const others = files.filter(({ land, gates }, i) => !isDeepStrictEqual(drawn[i], { land, gates }));
      const same = isDeepStrictEqual(played, known);
      const name = `${engine.name()} ${browser.version()}`;
      console.log(`${name}: ${same ? 'the same games' : 'OTHER GAMES'}`);
      console.log(`${name}: ${others.length > 0 ? 'OTHER MAPS' : `the same ${files.length} maps`}`);
      if (same && others.length === 0) return;
      if (!same) console.error(JSON.stringify({ known, played }, null, 2));
      if (others.length > 0) console.error(others.map((file) => file.name).join(', '));
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }),
);
