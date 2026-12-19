import { describe, expect, it } from 'vitest';
import { BAND_INK, BANDS, contrastRatio, PAIRS, TEXT, TOKENS } from '../src/contrast.ts';

describe('contrast (look §2)', () => {
  it('computes WCAG ratios: black on white is 21, a colour on itself 1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#c8402a', '#c8402a')).toBe(1);
    expect(contrastRatio([255, 255, 255], '#c8402a')).toBeCloseTo(4.97, 2);
  });

  for (const theme of ['light', 'dark'] as const) {
    it.each(PAIRS.map((pair) => [`${pair.fg} on ${pair.bg}`, pair] as const))(
      `${theme}: %s meets its target`,
      (_, pair) => {
        const ratio = contrastRatio(TOKENS[theme][pair.fg], TOKENS[theme][pair.bg]);
        expect(ratio, `${pair.use}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(pair.target);
      },
    );
  }

  it.each(Object.entries(BANDS))('the letter on the %s band is text-contrast', (_, band) => {
    expect(contrastRatio(BAND_INK, band)).toBeGreaterThanOrEqual(TEXT);
  });

  it('matches the ratios the spec lists', () => {
    const at = (theme: 'light' | 'dark', fg: keyof typeof TOKENS.light, bg: keyof typeof TOKENS.light) =>
      Number(contrastRatio(TOKENS[theme][fg], TOKENS[theme][bg]).toFixed(2));
    expect(at('light', 'ink', 'page')).toBe(15.05);
    expect(at('dark', 'ink', 'surface')).toBe(14.34);
    expect(at('light', 'on-brand', 'brand')).toBe(4.97);
    expect(at('light', 'brand', 'page')).toBe(4.35);
    expect(at('dark', 'brand', 'page')).toBe(3.71);
    expect(at('dark', 'focus', 'page')).toBe(7.52);
  });
});
