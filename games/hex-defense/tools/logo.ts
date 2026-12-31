// Draws the game's name for the hub's first screen (`logo` in game.json) in the game's own letters, white on nothing and
// cut close: `node tools/logo.ts`, after the name has changed. The screen reader takes the name from game.json, so only a
// look at the picture tells that the two are one.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const { title } = JSON.parse(readFileSync(at('game.json'), 'utf8')) as { title: { vi: string } };
const letters = readFileSync(at('client/ui/letters/nunito-latin-800-normal.woff2')).toString('base64');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const picture = await page.evaluate(
    async ([name, font]) => {
      const face = new FontFace('Letters', `url(data:font/woff2;base64,${font})`);
      document.fonts.add(await face.load());
      const canvas = document.createElement('canvas');
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
      const [size, edge] = [190, 5];
      const dress = () => {
        Object.assign(pen, { font: `${size}px Letters`, fillStyle: '#fff', strokeStyle: '#fff' });
        // An edge of its own colour makes the letters fuller and their corners rounder.
        Object.assign(pen, { lineWidth: edge, lineJoin: 'round', letterSpacing: '3px' });
      };
      dress();
      const { actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent } =
        pen.measureText(name);
      canvas.width = Math.ceil(actualBoundingBoxLeft + actualBoundingBoxRight + edge);
      canvas.height = Math.ceil(actualBoundingBoxAscent + actualBoundingBoxDescent + edge);
      // A new size forgets all that was set.
      dress();
      const [x, y] = [actualBoundingBoxLeft + edge / 2, actualBoundingBoxAscent + edge / 2];
      pen.strokeText(name, x, y);
      pen.fillText(name, x, y);
      return canvas.toDataURL('image/webp', 0.9).split(',')[1] as string;
    },
    [title.vi, letters] as const,
  );
  writeFileSync(at('client/logo.webp'), Buffer.from(picture, 'base64'));
  console.log(at('client/logo.webp'));
} finally {
  await browser.close();
}
