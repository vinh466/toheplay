// Page checks, run by `build` after `astro build` (packets K6 and K6b). Every built page must have a title, one meta
// description, exactly one <h1> and a robots meta with `noindex` and `nofollow`; no page may carry a canonical link,
// Open Graph tags or JSON-LD, since the app is closed (ADR-0009 §1). `robots.txt` must disallow everything.
// Usage: node scripts/check-pages.ts <dist dir>. Exits 1 and lists every problem when a page fails.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { htmlFiles, scripts, startTags, titleText } from './html.ts';

function metaContent(html: string, key: 'name' | 'property', value: string): string[] {
  return startTags(html, 'meta')
    .filter((tag) => tag.attributes.get(key)?.toLowerCase() === value)
    .map((tag) => tag.attributes.get('content') ?? '');
}

/** Checks one value that must appear exactly once and be non-empty; returns the problem, if any. */
function checkSingle(label: string, values: string[]): string[] {
  if (values.length === 0) return [`no ${label}`];
  if (values.length > 1) return [`${values.length} ${label} tags, expected one`];
  const value = values[0]?.trim() ?? '';
  if (value === '') return [`empty ${label}`];
  return [];
}

function checkRobotsMeta(html: string): string[] {
  const values = metaContent(html, 'name', 'robots');
  const problems = checkSingle('robots meta', values);
  if (problems.length > 0) return problems;
  const directives = (values[0] ?? '').split(',').map((directive) => directive.trim().toLowerCase());
  return ['noindex', 'nofollow']
    .filter((directive) => !directives.includes(directive))
    .map((directive) => `robots meta has no "${directive}"`);
}

/** The tags a closed app must not carry: a canonical link, Open Graph and JSON-LD. */
function checkNoSeo(html: string): string[] {
  const problems: string[] = [];
  const canonical = startTags(html, 'link').filter((tag) =>
    tag.attributes.get('rel')?.toLowerCase().split(/\s+/).includes('canonical'),
  );
  if (canonical.length > 0) problems.push('a canonical link, but the app is never indexed');
  const openGraph = startTags(html, 'meta').filter((tag) =>
    tag.attributes.get('property')?.toLowerCase().startsWith('og:'),
  );
  if (openGraph.length > 0) problems.push('Open Graph tags, but the app is never indexed');
  const jsonLd = scripts(html).filter(
    (script) => script.attributes.get('type')?.trim().toLowerCase() === 'application/ld+json',
  );
  if (jsonLd.length > 0) problems.push('JSON-LD, but the app is never indexed');
  return problems;
}

/** Every problem of one page; empty when it passes. */
export function checkPage(html: string): string[] {
  const title = titleText(html);
  const h1Count = startTags(html, 'h1').length;
  return [
    ...checkSingle('<title>', title === undefined ? [] : [title]),
    ...checkSingle('meta description', metaContent(html, 'name', 'description')),
    ...(h1Count === 1 ? [] : [`${h1Count} <h1> elements, expected exactly one`]),
    ...checkRobotsMeta(html),
    ...checkNoSeo(html),
  ];
}

/**
 * Every problem of a `robots.txt`; empty when it passes. It must hold a group for `User-agent: *` with
 * `Disallow: /`, and no `Allow` line anywhere.
 */
export function checkRobotsTxt(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim())
    .filter((line) => line !== '')
    .map((line) => {
      const colon = line.indexOf(':');
      return colon < 0
        ? { field: line.toLowerCase(), value: '' }
        : { field: line.slice(0, colon).trim().toLowerCase(), value: line.slice(colon + 1).trim() };
    });
  const problems: string[] = [];
  let inStarGroup = false;
  let lastWasAgent = false;
  let disallowsAll = false;
  for (const { field, value } of lines) {
    if (field === 'user-agent') {
      inStarGroup = (lastWasAgent && inStarGroup) || value === '*';
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (field === 'allow') problems.push(`an Allow line: ${value}`);
    if (field === 'disallow' && inStarGroup && value === '/') disallowsAll = true;
  }
  if (!disallowsAll) problems.unshift('no "Disallow: /" for "User-agent: *"');
  return problems;
}

/** Checks every `.html` file under `dir` and its `robots.txt`; returns the problems by file. */
export function checkDir(dir: string): Map<string, string[]> {
  const failures = new Map<string, string[]>();
  for (const file of htmlFiles(dir)) {
    const problems = checkPage(readFileSync(join(dir, file), 'utf8'));
    if (problems.length > 0) failures.set(file, problems);
  }
  const robots = join(dir, 'robots.txt');
  const robotsProblems = existsSync(robots) ? checkRobotsTxt(readFileSync(robots, 'utf8')) : ['missing'];
  if (robotsProblems.length > 0) failures.set('robots.txt', robotsProblems);
  return failures;
}

function main(args: string[]): number {
  const dir = resolve(args[0] ?? 'dist');
  const files = htmlFiles(dir);
  if (files.length === 0) {
    console.error(`check-pages: no .html files in ${dir}`);
    return 1;
  }
  const failures = checkDir(dir);
  for (const [file, problems] of failures) {
    for (const problem of problems) console.error(`check-pages: ${file}: ${problem}`);
  }
  if (failures.size > 0) {
    console.error(`check-pages: ${failures.size} of ${files.length + 1} files (pages and robots.txt) fail`);
    return 1;
  }
  const pages = files.length === 1 ? '1 page passes' : `${files.length} pages pass`;
  console.log(`check-pages: ${pages}; robots.txt disallows everything`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
