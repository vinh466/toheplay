// The soft look is readable whatever hue a game chooses: every pair of colours that words stand on, by day and by night.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../soft.css', import.meta.url), 'utf8');

/** `l c h` of a token at a hue; `side` 0 by day, 1 by night. */
function token(name: string, side: 0 | 1, hue: number): [number, number, number] {
  const text = new RegExp(`--tohe-${name}: light-dark\\((.*)\\);`).exec(css)?.[1];
  const found = [
    ...(text ?? '').matchAll(/oklch\(([\d.]+) ([\d.]+) (?:([\d.]+)|(?:calc\()?var\(--hue\)(?: \+ (\d+)\))?)\)/g),
  ];
  const colour = found[side];
  if (found.length !== 2 || !colour) throw new Error(`--tohe-${name} is not light-dark(oklch(…), oklch(…))`);
  return [Number(colour[1]), Number(colour[2]), colour[3] ? Number(colour[3]) : hue + Number(colour[4] ?? 0)];
}

/** The relative luminance of an OKLCH colour, each channel held inside sRGB. Matrices: CSS Color 4. */
function luminance([l, c, h]: [number, number, number]): number {
  const [a, b] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const held = (value: number) => Math.min(1, Math.max(0, value));
  const red = held(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S);
  const green = held(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S);
  const blue = held(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const PAIRS: readonly (readonly [words: string, on: readonly string[], ratio: number])[] = [
  ['ink', ['page', 'page-end', 'surface', 'soft'], 7],
  ['ink-soft', ['page', 'page-end', 'surface', 'soft'], 4.5],
  ['accent', ['surface', 'soft'], 4.5],
  ['danger', ['page', 'surface'], 4.5],
  ['on-brand', ['brand', 'brand-strong'], 4.5],
  ['notice-ink', ['notice'], 4.5],
  ['focus', ['page', 'page-end', 'surface'], 3],
  ['line-ink', ['page', 'page-end', 'surface'], 3],
];

describe.each([
  ['by day', 0],
  ['by night', 1],
] as const)('%s', (_name, side) => {
  it.each(PAIRS)('%s is readable on %s', (words, grounds, ratio) => {
    const low: string[] = [];
    for (const ground of grounds) {
      for (let hue = 0; hue < 360; hue += 5) {
        const pair = [luminance(token(words, side, hue)), luminance(token(ground, side, hue))].sort((a, b) => b - a);
        const got = ((pair[0] ?? 0) + 0.05) / ((pair[1] ?? 0) + 0.05);
        if (got < ratio) low.push(`${ground} at hue ${hue}: ${got.toFixed(2)}`);
      }
    }
    expect(low).toEqual([]);
  });
});
