// The look in a browser (look §8): every screen renders in light and dark, and every piece of text on it meets its
// WCAG AA contrast target against the colour behind it, computed with packages/ui's `contrastRatio`. In place of
// axe's color-contrast rule, which would be a new dependency (a T3 change, ADR-0006): the same check, on the
// computed colours.
import type { Page } from '@playwright/test';
import { contrastRatio, LARGE, TEXT } from '@toheplay/ui/contrast';
import { e2eOrigins } from './harness.ts';
import { expect, join, test } from './support.ts';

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
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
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
      await expect(page.getByRole('heading', { name: 'Tò He', level: 1 })).toBeVisible();
      await expectReadable(page, 'the shelf');

      await page.goto(url('hello'));
      await expect(page.frameLocator('iframe.game-frame').locator('#tap')).toBeEnabled();
      await expectReadable(page, 'the game screen');

      await page.goto(url('me'));
      await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
      await expectReadable(page, 'the profile');

      await page.goto(url('nope'));
      await expect(page.getByRole('heading', { name: 'Không có trang này.' })).toBeVisible();
      await expectReadable(page, 'not found');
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
    await expect(page.getByRole('heading', { name: 'Mở bằng trình duyệt' })).toBeVisible();
    await expect(page).toHaveURL(url('join'));
    test.skip(browserName !== 'chromium', 'the clipboard is read only where Playwright can grant it');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Chép link' }).click();
    await expect(page.getByRole('button', { name: 'Đã chép' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/play\/join#invite=ABCD2345$/);
  });
});
