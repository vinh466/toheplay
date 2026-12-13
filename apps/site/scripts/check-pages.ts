// Page checks, run by `build` after `astro build` (packet K6, S2; v1 PRD §5.3). Every built page must have a title, a
// description, a canonical link, Open Graph title, description and URL, exactly one <h1>, and valid JSON-LD.
// Usage: node scripts/check-pages.ts <dist dir>. Exits 1 and lists every problem when a page fails.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { htmlFiles, scripts, startTags, titleText } from './html.ts';

function isAbsoluteHttpUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === 'https:' || protocol === 'http:';
}

function metaContent(html: string, key: 'name' | 'property', value: string): string[] {
  return startTags(html, 'meta')
    .filter((tag) => tag.attributes.get(key) === value)
    .map((tag) => tag.attributes.get('content') ?? '');
}

/** Checks one value that must appear exactly once and be non-empty; returns the problem, if any. */
function checkSingle(label: string, values: string[], absoluteUrl = false): string[] {
  if (values.length === 0) return [`no ${label}`];
  if (values.length > 1) return [`${values.length} ${label} tags, expected one`];
  const value = values[0]?.trim() ?? '';
  if (value === '') return [`empty ${label}`];
  if (absoluteUrl && !isAbsoluteHttpUrl(value)) return [`${label} is not an absolute http(s) URL: ${value}`];
  return [];
}

function checkJsonLd(html: string): string[] {
  const blocks = scripts(html).filter((script) => script.attributes.get('type') === 'application/ld+json');
  if (blocks.length === 0) return ['no JSON-LD'];
  return blocks.flatMap((block, index) => {
    const label = blocks.length > 1 ? `JSON-LD #${index + 1}` : 'JSON-LD';
    let data: unknown;
    try {
      data = JSON.parse(block.text);
    } catch {
      return [`${label} is not valid JSON`];
    }
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return [`${label} is not a JSON object`];
    const record = data as Record<string, unknown>;
    const problems: string[] = [];
    if (record['@context'] !== 'https://schema.org') problems.push(`${label} has no "@context": "https://schema.org"`);
    if (typeof record['@type'] !== 'string' || record['@type'] === '') problems.push(`${label} has no "@type"`);
    return problems;
  });
}

/** Every problem of one page; empty when it passes. */
export function checkPage(html: string): string[] {
  const title = titleText(html);
  const canonical = startTags(html, 'link')
    .filter((tag) => tag.attributes.get('rel')?.toLowerCase().split(/\s+/).includes('canonical'))
    .map((tag) => tag.attributes.get('href') ?? '');
  const h1Count = startTags(html, 'h1').length;
  return [
    ...checkSingle('<title>', title === undefined ? [] : [title]),
    ...checkSingle('meta description', metaContent(html, 'name', 'description')),
    ...checkSingle('canonical link', canonical, true),
    ...checkSingle('og:title', metaContent(html, 'property', 'og:title')),
    ...checkSingle('og:description', metaContent(html, 'property', 'og:description')),
    ...checkSingle('og:url', metaContent(html, 'property', 'og:url'), true),
    ...(h1Count === 1 ? [] : [`${h1Count} <h1> elements, expected exactly one`]),
    ...checkJsonLd(html),
  ];
}

/** Checks every `.html` file under `dir`; returns the problems by file. */
export function checkDir(dir: string): Map<string, string[]> {
  const failures = new Map<string, string[]>();
  for (const file of htmlFiles(dir)) {
    const problems = checkPage(readFileSync(join(dir, file), 'utf8'));
    if (problems.length > 0) failures.set(file, problems);
  }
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
    console.error(`check-pages: ${failures.size} of ${files.length} pages fail`);
    return 1;
  }
  console.log(`check-pages: ${files.length} pages pass`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
