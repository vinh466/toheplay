// The kit's own test: runs the game checks on copies of the built games/hello, three of them broken on purpose, and
// asserts that exactly the matching checks fail. Needs games/hello built. Extra arguments go to Playwright, e.g.
// `--project chromium`.
//
//   node conformance/self-test.ts [playwright args]
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const helloDist = resolve(kitRoot, '../../games/hello/dist');

/** Each fixture: how it breaks the copy, and the checks that must fail (by the start of their title). */
const fixtures: Record<string, { breakIt: (dir: string) => void; fails: string[] }> = {
  intact: { breakIt: () => {}, fails: [] },
  'inline-script': {
    breakIt: (dir) =>
      editFile(join(dir, 'index.html'), (html) =>
        html.replace('</head>', '<script>document.title = "inline";</script></head>'),
      ),
    fails: ['no CSP violation and no uncaught error'],
  },
  'outside-request': {
    breakIt: (dir) => {
      // Outside the folder on the games host, and on another origin (the discard port, so nothing leaves the host).
      writeFileSync(
        join(dir, 'leak.js'),
        "fetch('../../elsewhere/data.json').catch(() => {});\nfetch('http://127.0.0.1:9/collect').catch(() => {});\n",
      );
      editFile(join(dir, 'index.html'), (html) =>
        html.replace('</head>', '<script type="module" src="./leak.js"></script></head>'),
      );
    },
    fails: ['no request leaves', 'no CSP violation and no uncaught error'],
  },
  'wrong-hello': {
    // The game's hello says 0.1.0; the manifest the hub loads says otherwise, so the hub must not answer it.
    breakIt: (dir) =>
      editFile(join(dir, 'game.json'), (json) => JSON.stringify({ ...JSON.parse(json), version: '0.1.1' })),
    fails: [
      'the handshake completes within 10 s',
      'the first message is a hello that matches the manifest',
      'a save round-trips',
      'pause and resume are delivered',
    ],
  },
};

function editFile(file: string, edit: (text: string) => string): void {
  const before = readFileSync(file, 'utf8');
  const after = edit(before);
  if (after === before) throw new Error(`the fixture did not change ${file}`);
  writeFileSync(file, after);
}

interface JsonSuite {
  title: string;
  suites?: JsonSuite[];
  specs?: {
    title: string;
    tests: { projectName: string; status: string; results: { error?: { message?: string } }[] }[];
  }[];
}

type Result = [describe: string, title: string, project: string, status: string, error: string];

/** Every test result as [describe title, spec title, project, status, first line of the first error]. */
function results(suite: JsonSuite, describe = ''): Result[] {
  const own = (suite.specs ?? []).flatMap((spec) =>
    spec.tests.map((t): Result => {
      const message = t.results.find((r) => r.error?.message)?.error?.message ?? '';
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strips terminal colours from Playwright's messages
      const clean = message.replace(/\u001b\[[0-9;]*m/g, '');
      return [describe, spec.title, t.projectName, t.status, clean.split('\n').find((line) => line.trim()) ?? ''];
    }),
  );
  return [
    ...own,
    ...(suite.suites ?? []).flatMap((child) => results(child, child.title.includes('@') ? child.title : describe)),
  ];
}

if (!existsSync(join(helloDist, 'game.json'))) {
  console.error('self-test: build games/hello first (pnpm build)');
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'toheplay-conformance-self-test-'));
const report = join(work, 'report.json');
try {
  for (const [name, fixture] of Object.entries(fixtures)) {
    const dir = join(work, name);
    cpSync(helloDist, dir, { recursive: true });
    fixture.breakIt(dir);
  }
  const dirs = Object.keys(fixtures).map((name) => join(work, name));
  const run = spawnSync(
    process.execPath,
    [
      resolve(kitRoot, 'src/cli.ts'),
      '--tap',
      'hello=#tap',
      ...dirs,
      '--',
      'game.spec',
      '--reporter=json',
      ...process.argv.slice(2),
    ],
    { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: report } },
  );
  if (!existsSync(report)) {
    console.error(`self-test: Playwright wrote no report (exit ${run.status})`);
    process.exit(1);
  }
  const all = (JSON.parse(readFileSync(report, 'utf8')) as { suites: JsonSuite[] }).suites.flatMap((s) => results(s));
  const problems: string[] = [];
  const projects = [...new Set(all.map(([, , project]) => project))];
  for (const [name, fixture] of Object.entries(fixtures)) {
    const mine = all.filter(([describe]) => describe.endsWith(`${name})`));
    if (mine.length === 0) problems.push(`${name}: no results`);
    for (const project of projects) {
      const failed = mine
        .filter(([, , p, status]) => p === project && status !== 'expected')
        .map(([, title, , status]) => `${title} (${status})`)
        .sort();
      const expected = mine
        .filter(([, title, p]) => p === project && fixture.fails.some((start) => title.startsWith(start)))
        .map(([, title]) => `${title} (unexpected)`)
        .sort();
      const line = `${name} [${project}]: failed ${JSON.stringify(failed)}`;
      if (JSON.stringify(failed) !== JSON.stringify(expected) || expected.length !== fixture.fails.length) {
        const surprise = mine.find(
          ([, title, p, status]) =>
            p === project && status !== 'expected' && !fixture.fails.some((start) => title.startsWith(start)),
        );
        const why = surprise
          ? `; first unexpected error: ${stripVTControlCharacters(surprise[4])
              .replace(/\s*\n\s*/g, ' | ')
              .trim()
              .slice(0, 800)}`
          : '';
        problems.push(`${line}, expected ${JSON.stringify(fixture.fails)}${why}`);
      } else {
        console.log(`ok  ${line}`);
      }
    }
  }
  if (problems.length > 0) {
    for (const problem of problems) console.error(`BAD ${problem}`);
    process.exit(1);
  }
  console.log(`self-test: every fixture fails exactly its checks, in ${projects.join(' and ')}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
