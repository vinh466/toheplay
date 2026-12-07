// The JS budget measurement, run by `build` after check-pages (packet K6, S4; ADR-0006). For every built page it
// sums the JavaScript the page ships: inline scripts, `<script src>`, `<link rel="modulepreload">`, and the static
// imports of those files, each file once. Bytes are raw and gzip (each file compressed on its own, as served).
// Dynamic `import()` is not followed. It writes `<dist>/budget.json` and prints it. It measures only: no limit yet.
// Usage: node scripts/measure-js.ts <dist dir>.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { htmlFiles, pagePath, scripts, startTags } from './html.ts';

export interface PageBudget {
  /** Bytes of JavaScript, uncompressed. */
  readonly raw: number;
  /** Bytes of JavaScript, each file and inline script gzip-compressed on its own. */
  readonly gzip: number;
  /** The script files counted, as site paths; inline scripts count as `(inline)`. */
  readonly files: readonly string[];
}

export interface Budget {
  readonly note: string;
  readonly pages: Readonly<Record<string, PageBudget>>;
}

const JS_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript']);
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[\w*{}\s,$]*?\s*from\s*)?["']([^"']+)["']/g;

function isJsType(type: string | undefined): boolean {
  return JS_TYPES.has((type ?? '').trim().toLowerCase());
}

function gzipBytes(content: Buffer | string): number {
  return gzipSync(content, { level: 9 }).length;
}

/** Resolves a URL found in a page or a script to a site path, or undefined when it leaves the site. */
function toSitePath(reference: string, fromSitePath: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(reference) || reference.startsWith('//')) return undefined;
  const clean = reference.split(/[?#]/)[0] ?? '';
  if (clean === '') return undefined;
  return clean.startsWith('/') ? posix.normalize(clean) : posix.join(posix.dirname(fromSitePath), clean);
}

/** Measures one page; `file` is its path relative to `dist`. */
export function measurePage(dist: string, file: string): PageBudget {
  const html = readFileSync(join(dist, file), 'utf8');
  const pageSitePath = `/${file}`;
  let raw = 0;
  let gzip = 0;
  const files: string[] = [];
  const counted = new Set<string>();
  const queue: string[] = [];

  for (const script of scripts(html)) {
    if (!isJsType(script.attributes.get('type'))) continue;
    const src = script.attributes.get('src');
    if (src !== undefined) {
      const sitePath = toSitePath(src, pageSitePath);
      if (sitePath === undefined) throw new Error(`measure-js: ${file} loads a script from outside the site: ${src}`);
      queue.push(sitePath);
    } else if (script.text.trim() !== '') {
      raw += Buffer.byteLength(script.text);
      gzip += gzipBytes(script.text);
      files.push('(inline)');
    }
  }
  for (const link of startTags(html, 'link')) {
    const rel = link.attributes.get('rel')?.toLowerCase().split(/\s+/) ?? [];
    const href = link.attributes.get('href');
    if (!rel.includes('modulepreload') || href === undefined) continue;
    const sitePath = toSitePath(href, pageSitePath);
    if (sitePath !== undefined) queue.push(sitePath);
  }

  while (queue.length > 0) {
    const sitePath = queue.shift() as string;
    if (counted.has(sitePath)) continue;
    counted.add(sitePath);
    const path = join(dist, sitePath);
    if (!existsSync(path)) throw new Error(`measure-js: ${file} references ${sitePath}, which is not in the build`);
    const content = readFileSync(path);
    raw += content.length;
    gzip += gzipBytes(content);
    files.push(sitePath);
    for (const match of content.toString('utf8').matchAll(STATIC_IMPORT)) {
      const next = toSitePath(match[1] ?? '', sitePath);
      if (next !== undefined && /\.m?js$/.test(next)) queue.push(next);
    }
  }
  return { raw, gzip, files };
}

export function measure(dist: string): Budget {
  const pages: Record<string, PageBudget> = {};
  for (const file of htmlFiles(dist)) pages[pagePath(file)] = measurePage(dist, file);
  return {
    note: 'JavaScript each page ships, in bytes. Measured only; no limit is set yet (packet K6, S4).',
    pages,
  };
}

function main(args: string[]): number {
  const dist = resolve(args[0] ?? 'dist');
  const budget = measure(dist);
  const out = join(dist, 'budget.json');
  writeFileSync(out, `${JSON.stringify(budget, null, 2)}\n`);
  console.log(`measure-js: JavaScript per page in bytes, written to ${relative(process.cwd(), out)}`);
  for (const [path, page] of Object.entries(budget.pages)) {
    console.log(`  ${path.padEnd(32)} raw ${String(page.raw).padStart(8)}  gzip ${String(page.gzip).padStart(8)}`);
  }
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
