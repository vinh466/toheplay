// The look's standard (look §4): the hub and the site write no colour, shadow or corner of their own.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../..', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(css|tsx|astro)$/.test(name))
    .map((name) => join(dir, name));
}

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
  ['a colour outside the tokens', /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i],
  [
    'a named colour',
    /(?:color|background|border|outline|fill|stroke)[\w-]*\s*:[^;]*\b(?:white|black|gr[ae]y|silver|red|orange|yellow|green|blue|purple|pink|brown|navy|teal|gold)\b/i,
  ],
  ['a gradient outside the tokens', /gradient\(/],
  ['a shadow', /(?:box|text)-shadow\s*:(?!\s*none)/],
  ['a blur', /(?:backdrop-)?filter\s*:/],
  ['a corner outside the tokens', /border-[\w-]*radius\s*:(?!(?:\s*(?:0|var\(--tohe-radius-[a-z]+\)))+\s*;)/],
];

const broken = (line: string) => FORBIDDEN.filter(([, pattern]) => pattern.test(line)).map(([what]) => what);

describe('the standard of the look (look §4)', () => {
  it.each([
    'color: #fff;',
    'color: white;',
    'background: hwb(0 0% 0%);',
    'background: linear-gradient(var(--tohe-page), var(--tohe-soft));',
    'border-top-left-radius: 20px;',
    'border-radius: 0 0 20px 20px;',
    'box-shadow: 0 1px 2px var(--tohe-ink);',
    'backdrop-filter: blur(4px);',
  ])('refuses %s', (line) => expect(broken(line)).not.toEqual([]));

  it.each([
    'color: var(--tohe-ink);',
    'white-space: nowrap;',
    'border-radius: var(--tohe-radius-card) var(--tohe-radius-card) 0 0;',
    'box-shadow: none;',
  ])('allows %s', (line) => expect(broken(line)).toEqual([]));

  it.each([...files('apps/play/src'), ...files('apps/site/src'), 'packages/ui/base.css'])('%s keeps it', (file) => {
    const lines = readFileSync(join(root, file), 'utf8').split('\n');
    const found = lines.flatMap((line, i) =>
      // The browser's own bar takes a value, not a token (look §3).
      line.includes('name="theme-color"') ? [] : broken(line).map((what) => `${file}:${i + 1}: ${what}`),
    );
    expect(found).toEqual([]);
  });
});
