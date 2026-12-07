// Checks the module boundary rule of ADR-0002 (rule 1) in apps/api/src. Zero dependencies; runs on Node >= 23.6
// (type stripping). The rule is in apps/api/src/modules/README.md.
//
//   node scripts/check-boundaries.ts           check apps/api/src, exit 1 on any problem
//   node scripts/check-boundaries.ts <dir>     check another source root laid out the same way (the fixtures)
//
// Rules, for every import whose target is inside the source root:
//   1. A file in modules/<a>/ imports another module <b> only through modules/<b>/index.ts.
//   2. Any other file outside modules/<b>/ imports it only through modules/<b>/index.ts too.
//   3. A file in platform/ imports nothing under modules/.
// Imports between files of the root must be relative with a literal specifier: a subpath import ('#...') or a
// dynamic import() of a computed path cannot be checked, so both are problems. Package imports are not checked.
// Imports are found by pattern, not by a parser: an import written inside a comment or a string is checked too, which
// can only make the check stricter.
//
// Fixture tests: scripts/check-boundaries.test.ts (node --test).

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SOURCE = join(root, 'apps/api/src');
const SOURCE_FILE = /\.(?:[cm]?ts|[cm]?js|tsx|jsx)$/;

const LITERAL_IMPORTS = [
  /\bfrom\s*(['"])([^'"\n]+)\1/g, // import … from '…', export … from '…'
  /\bimport\s*(['"])([^'"\n]+)\1/g, // import '…'
  /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*[,)]/g, // import('…')
  /\brequire\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g, // require('…')
];
const COMPUTED_IMPORT = /\bimport\s*\(\s*(?!['"])/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (SOURCE_FILE.test(name) && !name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

// The module a source-root-relative POSIX path belongs to, or undefined.
function moduleOf(path: string): string | undefined {
  const m = /^modules\/([^/]+)\//.exec(path);
  return m?.[1];
}

function isEntryPoint(path: string, module: string): boolean {
  return path.replace(/\.(?:[cm]?ts|[cm]?js)$/, '') === `modules/${module}/index`;
}

// Returns one line per problem, `<file>:<line>: <what>`, with the file relative to the repository root.
export function checkBoundaries(sourceRoot: string = DEFAULT_SOURCE): string[] {
  const problems: string[] = [];
  const base = resolve(sourceRoot);

  for (const file of walk(base)) {
    const from = relative(base, file).split(sep).join('/');
    const fromModule = moduleOf(from);
    const inPlatform = from.startsWith('platform/');
    const text = readFileSync(file, 'utf8');
    const report = (index: number, what: string) =>
      problems.push(`${relative(root, file).split(sep).join('/')}:${lineOf(text, index)}: ${what}`);

    for (const match of text.matchAll(COMPUTED_IMPORT)) {
      report(match.index, 'dynamic import() of a computed path; the boundary check cannot follow it');
    }

    for (const pattern of LITERAL_IMPORTS) {
      for (const match of text.matchAll(pattern)) {
        const specifier = match[2] ?? '';
        if (specifier.startsWith('#')) {
          report(match.index, `subpath import "${specifier}"; use a relative import`);
          continue;
        }
        if (!specifier.startsWith('.')) continue; // a package
        const target = posix.normalize(posix.join(posix.dirname(from), specifier));
        if (target.startsWith('../')) continue; // outside the source root
        if (!target.startsWith('modules/')) continue;

        if (inPlatform) {
          report(match.index, `platform/ imports "${specifier}"; platform/ may not import any module`);
          continue;
        }
        const toModule = moduleOf(target);
        if (toModule === undefined || toModule === fromModule) continue;
        if (!isEntryPoint(target, toModule)) {
          const who = fromModule === undefined ? from : `module "${fromModule}"`;
          report(
            match.index,
            `${who} imports "${specifier}", inside module "${toModule}"; import modules/${toModule}/index.ts instead`,
          );
        }
      }
    }
  }
  return problems.sort();
}

if (import.meta.main) {
  const sourceRoot = process.argv[2] === undefined ? DEFAULT_SOURCE : resolve(process.argv[2]);
  const problems = checkBoundaries(sourceRoot);
  const shown = relative(root, sourceRoot).split(sep).join('/') || '.';
  if (problems.length > 0) {
    console.error(`check-boundaries: ${problems.length} problem(s) in ${shown}:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`check-boundaries: ok (${shown})`);
}
