// Chạm Ghép's own colours (client/look.css): its text keeps its contrast in both themes, and the dark values, written
// twice (for the device and for the hub's theme), stay equal.
import { readFileSync } from 'node:fs';
import { contrastRatio, LARGE, TEXT } from '@toheplay/ui/contrast';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../client/look.css', import.meta.url), 'utf8');
const [first = '', rest = ''] = css.split('@media (prefers-color-scheme: dark)');
const [device = '', after = ''] = rest.split(':root[data-theme="dark"]');
const forced = after.slice(0, after.indexOf('}'));

function colours(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--tohe-([a-z-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2] ?? '']));
}

const PAIRS = [
  ['ink', 'page', TEXT],
  ['ink', 'surface', TEXT],
  ['ink-soft', 'page', TEXT],
  ['ink-soft', 'surface', TEXT],
  ['ink-soft', 'soft', TEXT],
  ['accent', 'soft', TEXT],
  ['on-brand', 'brand', TEXT],
  ['on-brand', 'brand-strong', TEXT],
  ['danger', 'surface', TEXT],
  ['notice-ink', 'notice', TEXT],
  ['notice-ink', 'page', LARGE],
  ['notice-ink', 'surface', LARGE],
  ['notice-ink', 'soft', LARGE],
  ['focus', 'page', LARGE],
  ['line-ink', 'surface', LARGE],
] as const;

describe('the look of Chạm Ghép', () => {
  it('writes the same dark colours for the device and for the hub', () => {
    expect(Object.keys(colours(device)).length).toBeGreaterThan(10);
    expect(colours(forced)).toEqual(colours(device));
  });

  for (const [theme, block] of [
    ['light', first],
    ['dark', device],
  ] as const) {
    it.each(PAIRS)(`${theme}: %s on %s`, (fg, bg, target) => {
      const values = colours(block);
      expect(contrastRatio(values[fg] ?? '', values[bg] ?? '')).toBeGreaterThanOrEqual(target);
    });
  }
});
