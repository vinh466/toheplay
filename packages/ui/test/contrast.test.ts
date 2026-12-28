import { describe, expect, it } from 'vitest';
import { contrastRatio, hexToRgb, PAIRS, STAGE, TEXT, TOKENS } from '../src/contrast.ts';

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

  it("keeps the stage's words readable over any picture, a white one included", () => {
    const [r, g, b] = hexToRgb(STAGE.stage).map((c) => c * STAGE.leastShade + 255 * (1 - STAGE.leastShade));
    expect(contrastRatio(STAGE['on-stage'], [r as number, g as number, b as number])).toBeGreaterThanOrEqual(TEXT);
  });
});
