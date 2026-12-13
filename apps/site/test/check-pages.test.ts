import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkDir, checkPage } from '../scripts/check-pages.ts';

const pages = fileURLToPath(new URL('./fixtures/pages/', import.meta.url));
const good = readFileSync(`${pages}good.html`, 'utf8');

describe('checkPage', () => {
  it('passes a page with every required element', () => {
    expect(checkPage(good)).toEqual([]);
  });

  it('fails the fixture page without a description', () => {
    expect(checkPage(readFileSync(`${pages}no-description.html`, 'utf8'))).toEqual(['no meta description']);
  });

  it.each([
    ['<title>', /<title>[^<]*<\/title>/, '', 'no <title>'],
    ['an empty title', /<title>[^<]*<\/title>/, '<title> </title>', 'empty <title>'],
    ['the canonical link', /<link rel="canonical"[^>]*>/, '', 'no canonical link'],
    [
      'an absolute canonical URL',
      /<link rel="canonical"[^>]*>/,
      '<link rel="canonical" href="/games/hello/">',
      'canonical link is not an absolute http(s) URL: /games/hello/',
    ],
    ['og:title', /<meta property="og:title"[^>]*>/, '', 'no og:title'],
    ['og:description', /<meta property="og:description"[^>]*>/, '', 'no og:description'],
    ['og:url', /<meta property="og:url"[^>]*>/, '', 'no og:url'],
    ['the <h1>', /<h1>Xin chào<\/h1>/, '', '0 <h1> elements, expected exactly one'],
    ['a single <h1>', /<h1>Xin chào<\/h1>/, '<h1>A</h1><h1>B</h1>', '2 <h1> elements, expected exactly one'],
    ['JSON-LD', /<script type="application\/ld\+json">[^<]*<\/script>/, '', 'no JSON-LD'],
    [
      'valid JSON in JSON-LD',
      /<script type="application\/ld\+json">[^<]*<\/script>/,
      '<script type="application/ld+json">{"@type":</script>',
      'JSON-LD is not valid JSON',
    ],
    [
      'a schema.org context in JSON-LD',
      /<script type="application\/ld\+json">[^<]*<\/script>/,
      '<script type="application/ld+json">{"@type":"VideoGame"}</script>',
      'JSON-LD has no "@context": "https://schema.org"',
    ],
    [
      'a type in JSON-LD',
      /<script type="application\/ld\+json">[^<]*<\/script>/,
      '<script type="application/ld+json">{"@context":"https://schema.org"}</script>',
      'JSON-LD has no "@type"',
    ],
  ])('requires %s', (_label, pattern, replacement, problem) => {
    const html = good.replace(pattern, replacement);
    expect(html).not.toBe(good);
    expect(checkPage(html)).toEqual([problem]);
  });

  it('refuses a second description', () => {
    const html = good.replace('</head>', '<meta name="description" content="Again"></head>');
    expect(checkPage(html)).toEqual(['2 meta description tags, expected one']);
  });

  it('does not count an <h1> inside a comment or a script', () => {
    const html = good.replace('</body>', '<script>document.write("<h1>x</h1>")</script></body>');
    expect(checkPage(html)).toEqual([]);
  });
});

describe('checkDir', () => {
  it('reports only the failing fixture page', () => {
    expect(checkDir(pages)).toEqual(new Map([['no-description.html', ['no meta description']]]));
  });
});
