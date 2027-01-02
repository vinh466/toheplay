// The look in a browser (look §8): every screen renders in light and dark, and every piece of text on it meets its
// WCAG AA contrast target against the colour behind it, computed with packages/ui's `contrastRatio`. In place of
// axe's color-contrast rule, which would be a new dependency (a T3 change, ADR-0006): the same check, on the
// computed colours.
import type { Page } from '@playwright/test';
import { contrastRatio, LARGE, TEXT } from '@toheplay/ui/contrast';
import { e2eOrigins } from './harness.ts';
import { expect, join, test } from './support.ts';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';

const url = (path: string) => `${e2eOrigins().play}/play/${path}`;

interface Painted {
  text: string;
  fg: [number, number, number, number];
  bg: [number, number, number];
  large: boolean;
}

/** Every visible piece of text on the page, its colour, the solid colour behind it, and whether it is large. */
function paintedText(): Painted[] {
  const rgba = (value: string): [number, number, number, number] => {
    const parts = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  };
  /** The element and what is painted under its middle, top first: the header lies over the stage, its sibling. */
  const layers = (element: Element): Element[] => {
    element.scrollIntoView({ block: 'center' });
    const box = element.getBoundingClientRect();
    const under = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    const own = under.indexOf(element);
    if (own >= 0) return under.slice(own);
    const parents: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) parents.push(node);
    return parents;
  };
  const behind = (element: Element): [number, number, number] => {
    for (const node of layers(element)) {
      const [r, g, b, a] = rgba(getComputedStyle(node).backgroundColor);
      if (a > 0) return [r, g, b];
    }
    return rgba(getComputedStyle(document.documentElement).backgroundColor).slice(0, 3) as [number, number, number];
  };
  const out: Painted[] = [];
  // Behind an open modal the page is out of use, under its scrim: only the modal is read.
  const root = document.querySelector('dialog:modal') ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? '';
    const element = node.parentElement;
    if (!text || !element || element.closest('[hidden], dialog:not([open])')) continue;
    if (element.closest('button:disabled')) continue; // WCAG 1.4.3 exempts inactive controls.
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (box.width === 0 || box.height === 0 || style.visibility === 'hidden') continue;
    const size = Number.parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    out.push({ text, fg: rgba(style.color), bg: behind(element), large: size >= 24 || (bold && size >= 18.66) });
  }
  return out;
}

async function expectReadable(page: Page, screen: string) {
  const painted = await page.evaluate(paintedText);
  expect(painted.length, `${screen}: no text found`).toBeGreaterThan(0);
  for (const item of painted) {
    expect(item.fg[3], `${screen}: "${item.text}" is see-through`).toBe(1);
    const ratio = contrastRatio(item.fg.slice(0, 3) as [number, number, number], item.bg);
    expect(ratio, `${screen}: "${item.text}" at ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(item.large ? LARGE : TEXT);
  }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`the ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test('every screen meets its contrast targets', async ({ page, backend }) => {
      await join(page, backend);
      const page_ = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
      expect(page_).toBe(colorScheme === 'dark' ? 'rgb(10, 12, 15)' : 'rgb(255, 255, 255)');

      await page.goto(url(''));
      await expect(page.locator('.stage-play')).toBeVisible();
      await expectReadable(page, 'the shelf');

      await page.goto(url('hello'));
      await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
      await expectReadable(page, 'the game screen');

      await page.goto(url('me'));
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
      await expectReadable(page, 'the profile');

      await page.goto(url('nope'));
      await expect(page.getByRole('heading', { name: 'There is no such page.' })).toBeVisible();
      await expectReadable(page, 'not found');
    });
  });
}

/** The lightest thing painted in each box of a screenshot, as a colour. Read on a blank page, which has no CSP. */
async function lightest(page: Page, boxes: readonly { x: number; y: number; width: number; height: number }[]) {
  const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
  const blank = await page.context().newPage();
  try {
    return await blank.evaluate(
      async ({ picture, boxes }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${picture}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
        pen.drawImage(image, 0, 0);
        return boxes.map(({ x, y, width, height }) => {
          const { data } = pen.getImageData(Math.floor(x), Math.floor(y), Math.ceil(width), Math.ceil(height));
          let top: [number, number, number] = [0, 0, 0];
          for (let i = 0; i < data.length; i += 4) {
            const here: [number, number, number] = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
            if (here[0] + here[1] + here[2] > top[0] + top[1] + top[2]) top = here;
          }
          return top;
        });
      },
      { picture, boxes },
    );
  } finally {
    await blank.close();
  }
}

test.describe('over a white picture', () => {
  // WebKit sends a worker's requests past `route`, and the pictures would be the real ones.
  test.use({ serviceWorkers: 'block' });

  test('the words on the stage are readable, at every size (look §5)', async ({ page, backend }) => {
    // Before the first visit: a browser keeps the pictures it has seen.
    const white =
      '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><path fill="#fff" d="M0 0h900v900H0z"/></svg>';
    await page
      .context()
      .route(/\/(?:poster|cover)\.webp$/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: white }));
    await join(page, backend);
    for (const [width, height] of [
      [360, 640],
      [412, 800],
      [800, 360],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(url(''));
      await expect(page.locator('.stage-play')).toBeVisible();
      await expect
        .poll(() =>
          page.locator('.stage-picture').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth),
        )
        .toBe(900);
      await expect
        .poll(() =>
          page.locator('.stage-logo').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
        )
        .toBe(true);
      const words = ['.wordmark', '.stage-words h2', '.stage-words p'] as const;
      const boxes = await Promise.all(
        words.map(async (word) => (await page.locator(word).boundingBox()) ?? { x: 0, y: 0, width: 1, height: 1 }),
      );
      // What is under the words, without them.
      await page.evaluate(async (all) => {
        for (const word of all)
          for (const each of document.querySelectorAll<HTMLElement>(word)) each.style.opacity = '0';
        // Two frames: WebKit's picture may still hold the last one.
        for (let i = 0; i < 2; i++) await new Promise((next) => requestAnimationFrame(next));
      }, words);
      const [mark, title, line] = await lightest(page, boxes);
      const at = `${width} × ${height}`;
      expect(contrastRatio('#ffffff', mark ?? [255, 255, 255]), `${at}: the wordmark`).toBeGreaterThanOrEqual(LARGE);
      expect(contrastRatio('#ffffff', title ?? [255, 255, 255]), `${at}: the title`).toBeGreaterThanOrEqual(LARGE);
      expect(contrastRatio('#ffffff', line ?? [255, 255, 255]), `${at}: the line`).toBeGreaterThanOrEqual(TEXT);
    }
  });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`on an iPhone, ${colorScheme}`, () => {
    test.use({ colorScheme, userAgent: IPHONE });

    test('the steps to install, and the button that closes them, are readable', async ({ page, backend }) => {
      await join(page, backend);
      await page.goto(url(''));
      await page.getByRole('button', { name: 'Show me how' }).click();
      await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible();
      await expectReadable(page, 'the steps to install');
      await page.getByRole('button', { name: 'Got it' }).click();
      await expect(page.getByRole('heading', { name: 'Install Tò He' })).toHaveCount(0);
    });
  });
}

test.describe('inside Zalo (Q-030)', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36 Zalo android/12',
  });

  test('an invite opens on the in-app card, whose link still carries the invite', async ({ page, browserName }) => {
    await page.goto(url('join#invite=ABCD2345'));
    await expect(page.getByRole('heading', { name: 'Open in a browser' })).toBeVisible();
    await expect(page).toHaveURL(url('join'));
    test.skip(browserName !== 'chromium', 'the clipboard is read only where Playwright can grant it');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/play\/join#invite=ABCD2345$/);
  });
});
