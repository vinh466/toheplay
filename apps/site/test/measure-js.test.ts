import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { measure } from '../scripts/measure-js.ts';

const pages = fileURLToPath(new URL('./fixtures/pages/', import.meta.url));

function size(content: string | Buffer): { raw: number; gzip: number } {
  return { raw: Buffer.byteLength(content), gzip: gzipSync(content, { level: 9 }).length };
}

describe('measure', () => {
  it('sums inline scripts, script files and their static imports, per page', () => {
    const inline = size('console.log("inline");');
    const page = size(readFileSync(`${pages}_astro/page.js`));
    const chunk = size(readFileSync(`${pages}_astro/chunk.js`));
    const budget = measure(pages);
    expect(budget.pages['/good.html']).toEqual({
      raw: inline.raw + page.raw + chunk.raw,
      gzip: inline.gzip + page.gzip + chunk.gzip,
      files: ['(inline)', '/_astro/page.js', '/_astro/chunk.js'],
    });
  });

  it('counts no JavaScript for a page without scripts; a JSON data script is not JavaScript', () => {
    expect(measure(pages).pages['/no-description.html']).toEqual({ raw: 0, gzip: 0, files: [] });
  });
});
