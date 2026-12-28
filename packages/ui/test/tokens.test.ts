// tokens.css and src/contrast.ts hold the same values: the CSS for the browser, the TS for the checks.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STAGE, TOKENS } from '../src/contrast.ts';

const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
const [light = '', rest = ''] = css.split('@media (prefers-color-scheme: dark)');
const [dark = '', forced = ''] = rest.split(':root[data-theme="dark"]');

function declared(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--tohe-([a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]?.trim()]));
}

describe('tokens.css', () => {
  it.each([
    ['light', light],
    ['dark', dark],
  ] as const)('declares every %s colour of contrast.ts with the same value', (theme, block) => {
    const values = declared(block);
    for (const [token, value] of Object.entries(TOKENS[theme])) expect(values[token], token).toBe(value);
  });

  // Where the words stand on it is seen only in a browser: apps/play/e2e/look.spec.ts samples a white picture.
  it('declares the stage once, for both themes, each shade reaching what contrast.ts says', () => {
    const values = declared(light);
    expect(values.stage).toBe(STAGE.stage);
    expect(values['on-stage']).toBe(STAGE['on-stage']);
    for (const name of ['stage-button', 'stage-top', 'stage-foot']) {
      const shades = [...(values[name] ?? '').matchAll(/rgb\(10 12 15 \/ ([\d.]+)\)/g)].map((m) => Number(m[1]));
      expect(Math.max(...shades), name).toBeGreaterThanOrEqual(STAGE.leastShade);
    }
    expect(Object.keys(declared(dark)).some((name) => name.includes('stage'))).toBe(false);
  });

  it('follows the device, with no script: light on :root, dark under prefers-color-scheme', () => {
    expect(css).toContain('color-scheme: light dark;');
    expect(dark).not.toBe('');
  });

  it("lets a game's data-theme win over the device, with the same dark values (ADR-0013)", () => {
    expect(dark).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="light"] {\n  color-scheme: light;');
    expect(forced).toContain('color-scheme: dark;');
    expect(declared(forced)).toEqual(declared(dark));
  });
});
