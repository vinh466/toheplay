import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDir, checkPage, checkRobotsTxt } from '../scripts/check-pages.ts';

const pages = fileURLToPath(new URL('./fixtures/pages/', import.meta.url));
const good = readFileSync(`${pages}good.html`, 'utf8');
const ROBOTS = /<meta name="robots"[^>]*>/;

function withHead(tags: string): string {
  return good.replace('</head>', `${tags}</head>`);
}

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
    ['the <h1>', /<h1>Tò He<\/h1>/, '', '0 <h1> elements, expected exactly one'],
    ['a single <h1>', /<h1>Tò He<\/h1>/, '<h1>A</h1><h1>B</h1>', '2 <h1> elements, expected exactly one'],
    ['the robots meta', ROBOTS, '', 'no robots meta'],
    ['noindex in the robots meta', ROBOTS, '<meta name="robots" content="nofollow">', 'robots meta has no "noindex"'],
    ['nofollow in the robots meta', ROBOTS, '<meta name="robots" content="noindex">', 'robots meta has no "nofollow"'],
  ])('requires %s', (_label, pattern, replacement, problem) => {
    const html = good.replace(pattern, replacement);
    expect(html).not.toBe(good);
    expect(checkPage(html)).toEqual([problem]);
  });

  it('refuses a robots meta that allows indexing', () => {
    expect(checkPage(good.replace(ROBOTS, '<meta name="robots" content="index, follow">'))).toEqual([
      'robots meta has no "noindex"',
      'robots meta has no "nofollow"',
    ]);
  });

  it.each([
    ['a canonical link', '<link rel="canonical" href="https://example.test/">', 'a canonical link'],
    ['Open Graph', '<meta property="og:title" content="Tò He">', 'Open Graph tags'],
    [
      'JSON-LD',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite"}</script>',
      'JSON-LD',
    ],
  ])('refuses %s', (_label, tag, what) => {
    expect(checkPage(withHead(tag))).toEqual([`${what}, but the app is never indexed`]);
  });

  it('refuses a second description', () => {
    expect(checkPage(withHead('<meta name="description" content="Again">'))).toEqual([
      '2 meta description tags, expected one',
    ]);
  });

  it('refuses a second robots meta', () => {
    expect(checkPage(withHead('<meta name="robots" content="index">'))).toEqual(['2 robots meta tags, expected one']);
  });

  it('does not count an <h1> inside a comment or a script', () => {
    const html = good.replace('</body>', '<script>document.write("<h1>x</h1>")</script></body>');
    expect(checkPage(html)).toEqual([]);
  });
});

describe('checkRobotsTxt', () => {
  it('passes a file that disallows everything', () => {
    expect(checkRobotsTxt('# closed\nUser-agent: *\nDisallow: /\n')).toEqual([]);
  });

  it('passes "*" in a group with other agents', () => {
    expect(checkRobotsTxt('User-agent: a\nUser-agent: *\nDisallow: /\n')).toEqual([]);
  });

  it.each([
    ['an empty file', ''],
    ['a file that disallows one path', 'User-agent: *\nDisallow: /private/\n'],
    ['a file that disallows nothing', 'User-agent: *\nDisallow:\n'],
    ['a file that disallows everything for one agent only', 'User-agent: somebot\nDisallow: /\n'],
  ])('fails %s', (_label, text) => {
    expect(checkRobotsTxt(text)).toEqual(['no "Disallow: /" for "User-agent: *"']);
  });

  it('fails an Allow line', () => {
    expect(checkRobotsTxt('User-agent: *\nDisallow: /\nAllow: /play\n')).toEqual(['an Allow line: /play']);
  });
});

describe('checkDir', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('reports only the failing fixture page', () => {
    expect(checkDir(pages)).toEqual(new Map([['no-description.html', ['no meta description']]]));
  });

  it('fails a build without robots.txt', () => {
    dir = mkdtempSync(join(tmpdir(), 'check-pages-'));
    writeFileSync(join(dir, 'index.html'), good);
    expect(checkDir(dir)).toEqual(new Map([['robots.txt', ['missing']]]));
  });
});
