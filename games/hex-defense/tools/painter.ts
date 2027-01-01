// A browser that draws moments of a game (pictures-page.ts): for pictures.ts and look.ts.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { BAKED } from './bake.ts';
import { oneFile } from './one-file.ts';
import type * as Page from './pictures-page.ts';

export async function painter(): Promise<{ paint(moment: Page.Moment): Promise<Buffer>; close(): Promise<void> }> {
  const { script } = await oneFile('./pictures-page.ts', 'pictures');
  const models = readFileSync(BAKED).toString('base64');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error));
  await page.addScriptTag({ content: script });
  return {
    async paint(moment) {
      const picture = await page.evaluate(
        ([moment, models]) => (globalThis as unknown as { pictures: typeof Page }).pictures.paint(moment, models),
        [moment, models] as const,
      );
      return Buffer.from(picture, 'base64');
    },
    close: () => browser.close(),
  };
}
