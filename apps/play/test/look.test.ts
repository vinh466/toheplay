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
  ['a colour outside the tokens', /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|oklab|color-mix)a?\(/i],
  ['a gradient outside the tokens', /gradient\(/],
  ['a shadow', /(?:box|text)-shadow\s*:(?!\s*none)/],
  ['a blur', /(?:backdrop-)?filter\s*:/],
  ['a corner outside the tokens', /border-radius\s*:(?!\s*(?:0|var\(--tohe-radius-))/],
];

describe('the standard of the look (look §4)', () => {
  it.each([...files('apps/play/src'), ...files('apps/site/src'), 'packages/ui/base.css'])('%s keeps it', (file) => {
    const lines = readFileSync(join(root, file), 'utf8').split('\n');
    const broken = lines.flatMap((line, i) =>
      // The browser's own bar takes a value, not a token (look §3).
      line.includes('name="theme-color"')
        ? []
        : FORBIDDEN.filter(([, pattern]) => pattern.test(line)).map(([what]) => `${file}:${i + 1}: ${what}`),
    );
    expect(broken).toEqual([]);
  });
});
