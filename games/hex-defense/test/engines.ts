// Plays the known games in Chromium and in WebKit: node test/engines.ts. Two phones in one room each play for
// themselves, so an engine that counts differently would tear them apart. Node is checked by known.test.ts.
// `pnpm conformance` runs this, on every pull request.

import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium, webkit } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import known from './known.json' with { type: 'json' };
import type { Known } from './known.ts';

const result = (await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: { entry: fileURLToPath(new URL('./known.ts', import.meta.url)), formats: ['iife'], name: 'games' },
  },
})) as Rolldown.RolldownOutput[];
const code = result[0]?.output[0].code;
if (!code) throw new Error('the known games did not build');

await Promise.all(
  [chromium, webkit].map(async (engine) => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      await page.addScriptTag({ content: code });
      const played = await page.evaluate(() =>
        (globalThis as unknown as { games: { playKnown(): Known } }).games.playKnown(),
      );
      const same = isDeepStrictEqual(played, known);
      console.log(`${engine.name()} ${browser.version()}: ${same ? 'the same games' : 'OTHER GAMES'}`);
      if (same) return;
      console.error(JSON.stringify({ known, played }, null, 2));
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }),
);
