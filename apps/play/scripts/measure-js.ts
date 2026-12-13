// The JS budget measurement of /play (packet K5a, H17; as K6 S4 for the site). The SPA serves one index.html for every
// route, so the JavaScript of /play/hello is the entry's scripts, its module preloads and their static imports, each
// file once. Bytes are raw and gzip (each file compressed on its own, as served). Dynamic `import()` is not followed.
// It writes `<dist>/budget.json` and prints it. It measures only: no limit until P1/P3 sets one.
// Usage: node scripts/measure-js.ts <dist dir>.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

export interface PageBudget {
  readonly raw: number;
  readonly gzip: number;
  /** The script files counted, as paths under /play/. */
  readonly files: readonly string[];
}

const BASE = '/play/';
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[\w*{}\s,$]*?\s*from\s*)?["']([^"']+)["']/g;

/** A URL found in the page or a script, as a path under the build, or `undefined` when it leaves the build. */
function toBuildPath(reference: string, from: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(reference) || reference.startsWith('//')) return undefined;
  const clean = reference.split(/[?#]/)[0] ?? '';
  if (clean === '') return undefined;
  const path = clean.startsWith('/') ? posix.normalize(clean) : posix.join(posix.dirname(from), clean);
  return path.startsWith(BASE) ? path.slice(BASE.length) : undefined;
}

/** Measures the JavaScript that `index.html` loads. */
export function measureEntry(dist: string): PageBudget {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const queue: string[] = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g)) {
    const path = toBuildPath(match[1] ?? '', `${BASE}index.html`);
    if (path === undefined)
      throw new Error(`measure-js: index.html loads a script from outside the build: ${match[1]}`);
    queue.push(path);
  }
  for (const match of html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+)"[^>]*>/g)) {
    const path = toBuildPath(match[1] ?? '', `${BASE}index.html`);
    if (path !== undefined) queue.push(path);
  }
  let raw = 0;
  let gzip = 0;
  const files: string[] = [];
  const counted = new Set<string>();
  while (queue.length > 0) {
    const path = queue.shift() as string;
    if (counted.has(path)) continue;
    counted.add(path);
    const file = join(dist, path);
    if (!existsSync(file)) throw new Error(`measure-js: index.html references ${path}, which is not in the build`);
    const content = readFileSync(file);
    raw += content.length;
    gzip += gzipSync(content, { level: 9 }).length;
    files.push(`${BASE}${path}`);
    for (const match of content.toString('utf8').matchAll(STATIC_IMPORT)) {
      const next = toBuildPath(match[1] ?? '', `${BASE}${path}`);
      if (next !== undefined && /\.m?js$/.test(next)) queue.push(next);
    }
  }
  return { raw, gzip, files };
}

function main(args: string[]): number {
  const dist = resolve(args[0] ?? 'dist');
  const budget = {
    note: 'JavaScript /play/hello ships, in bytes. Measured only; no limit is set yet (packet K5a, H17).',
    pages: { '/play/hello': measureEntry(dist) },
  };
  const out = join(dist, 'budget.json');
  writeFileSync(out, `${JSON.stringify(budget, null, 2)}\n`);
  console.log(`measure-js: JavaScript per page in bytes, written to ${relative(process.cwd(), out)}`);
  for (const [path, page] of Object.entries(budget.pages)) {
    console.log(`  ${path.padEnd(32)} raw ${String(page.raw).padStart(8)}  gzip ${String(page.gzip).padStart(8)}`);
  }
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
