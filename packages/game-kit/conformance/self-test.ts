// The kit's own test: runs the game checks on copies of the built games/hello, all but two of them broken on purpose, and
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
import { readGameWorkerConfig, WORKER_FILE, writeGameWorker } from '@toheplay/game-sdk/build';
import { networkReporter } from './playwright.ts';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const helloDist = resolve(kitRoot, '../../games/hello/dist');
/** The same game when it holds the whole screen (ADR-0018). */
const wholeDist = resolve(kitRoot, '../../games/hello/variants/whole/dist');

/**
 * Each fixture: the build it copies (default: `helloDist`), how it breaks the copy, and the checks that must fail (by
 * the start of their title). No name may end another's.
 */
const fixtures: Record<string, { from?: string; breakIt: (dir: string) => void; fails: string[] }> = {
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
      // Outside the folder on the game's origin, and on another origin (the discard port, so nothing leaves the host).
      writeFileSync(
        join(dir, 'leak.js'),
        "fetch('../../elsewhere/data.json').catch(() => {});\nfetch('http://127.0.0.1:9/collect').catch(() => {});\n",
      );
      editFile(join(dir, 'index.html'), (html) =>
        html.replace('<script', '<script type="module" src="./leak.js"></script><script'),
      );
    },
    fails: ['no request leaves', 'no CSP violation and no uncaught error'],
  },
  // The storage checks of packet K5a (H19): each fixture writes one kind of storage from a script of its own.
  cookie: {
    breakIt: (dir) => addScript(dir, "document.cookie = 'leak=1; path=/';\n"),
    fails: ['no cookie'],
  },
  'local-storage': {
    breakIt: (dir) => addScript(dir, "localStorage.setItem('leak', '1');\n"),
    fails: ['no storage outside save()'],
  },
  'indexed-db': {
    breakIt: (dir) => addScript(dir, "indexedDB.open('leak');\n"),
    fails: ['no storage outside save()'],
  },
  'cache-entry': {
    // Inside the folder, but not a file of the build.
    breakIt: (dir) =>
      addScript(
        dir,
        "caches.open('leak').then((cache) => cache.put('./not-built.txt', new Response('x'))).catch(() => {});\n",
      ),
    fails: ['no storage outside save()'],
  },
  // The origin private file system (contract §11, Q-025): the call alone fails, whatever the game does next.
  opfs: {
    breakIt: (dir) => addScript(dir, 'navigator.storage.getDirectory().catch(() => {});\n'),
    fails: ['no storage outside save()'],
  },
  // Writes the game cleans up before the run ends: only the call recorder sees them.
  'cookie-expired': {
    breakIt: (dir) =>
      addScript(
        dir,
        "document.cookie = 'leak=1; path=/';\ndocument.cookie = 'leak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';\n",
      ),
    fails: ['no cookie'],
  },
  'local-storage-removed': {
    breakIt: (dir) => addScript(dir, "localStorage.setItem('leak', '1');\nlocalStorage.removeItem('leak');\n"),
    fails: ['no storage outside save()'],
  },
  'indexed-db-deleted': {
    breakIt: (dir) =>
      addScript(
        dir,
        "const open = indexedDB.open('leak');\nopen.onsuccess = () => {\n  open.result.close();\n  indexedDB.deleteDatabase('leak');\n};\n",
      ),
    fails: ['no storage outside save()'],
  },
  'cache-entry-deleted': {
    breakIt: (dir) =>
      addScript(
        dir,
        "caches\n  .open('leak')\n  .then((cache) => cache.put('./not-built.txt', new Response('x')))\n  .then(() => caches.delete('leak'))\n  .catch(() => {});\n",
      ),
    fails: ['no storage outside save()'],
  },
  // A build without the SDK's service worker (packet K5c, O7): the game plays online, and not offline.
  'no-worker': {
    breakIt: (dir) => rmSync(join(dir, 'sw.js')),
    fails: ['plays offline after one online load'],
  },
  // A worker that registers and stores nothing: every request goes to the network, so offline the game has only the
  // HTTP cache. It must fail the offline check alone, which proves the check needs the worker's own answers.
  'pass-through-worker': {
    breakIt: (dir) => editFile(join(dir, 'sw.js'), () => "self.addEventListener('fetch', () => {});\n"),
    fails: ['plays offline after one online load'],
  },
  // Files on demand (ADR-0019): a game that asks for one as it starts, one that does so in the moment before `ready`, one
  // whose own worker fetches it for everybody, and one that saves only once it has it. The last cannot save offline
  // either, for it never had the file.
  'on-demand-early': {
    breakIt: (dir) => {
      nameOnDemand(dir, 'song.mp3');
      addScript(dir, "fetch('./song.mp3').catch(() => {});\n");
    },
    fails: ['asks for none of its files on demand before ready'],
  },
  'on-demand-same-moment': {
    breakIt: (dir) => {
      nameOnDemand(dir, 'song.mp3');
      changeSent(dir, "if (message.type === 'ready') fetch('./song.mp3').catch(() => {});");
    },
    fails: ['asks for none of its files on demand before ready'],
  },
  'on-demand-by-worker': {
    breakIt: (dir) => {
      nameOnDemand(dir, 'song.mp3');
      writeGameWorker(dir);
      // Without the SDK's mark it is the game's own, and stays as it is.
      const fetches = "self.addEventListener('install', () => fetch('./song.mp3').catch(() => {}));\n";
      editFile(join(dir, WORKER_FILE), (js) => `${js.slice(js.indexOf('\n') + 1)}${fetches}`);
    },
    fails: ['its worker fetches none of its files on demand'],
  },
  'on-demand-needed': {
    breakIt: (dir) => {
      nameOnDemand(dir, 'song.mp3');
      changeSent(
        dir,
        `if (message.type === 'save' && !self.song) {
    const sing = ({ ok }) => {
      self.song = ok;
      if (ok) this.postMessage(message);
    };
    fetch('./song.mp3').then(sing, () => {});
    return;
  }`,
      );
    },
    fails: ['starts, saves and is kept for offline without', 'plays offline after one online load'],
  },
  // A game that holds the whole screen, and three that hold it wrongly (ADR-0018, decision 7).
  'whole-screen': { from: wholeDist, breakIt: () => {}, fails: [] },
  'whole-silent': {
    from: wholeDist,
    breakIt: (dir) => changeSent(dir, "if (message.type === 'backed') return;"),
    fails: ['answers "back" within a second', 'lets the player go'],
  },
  'whole-holding': {
    from: wholeDist,
    breakIt: (dir) => changeSent(dir, "if (message.type === 'backed') message.stay = true;"),
    fails: ['lets the player go'],
  },
  'whole-needs-insets': {
    from: wholeDist,
    breakIt: (dir) =>
      addScript(
        dir,
        "addEventListener('message', ({ data }) => {\n  if (data?.type === 'init') data.insets.top.toFixed();\n});\n",
      ),
    fails: ['starts without insets'],
  },
  'wrong-hello': {
    // The game's hello says its built version; the manifest the hub loads says otherwise, so the hub must not answer.
    breakIt: (dir) =>
      editFile(join(dir, 'game.json'), (json) => JSON.stringify({ ...JSON.parse(json), version: '9.9.9' })),
    fails: [
      'the handshake completes within 10 s',
      'the first message is a hello that matches the manifest',
      'a save round-trips',
      'pause and resume are delivered',
      'plays offline after one online load',
      'settings reach the game during play',
      'starts on an init without a theme',
    ],
  },
};

/**
 * Adds `code` to the copy as a module script of its own, `leak.js`, which the production CSP allows. It stands before the
 * game's: modules run in their order, and after it `init` could come before `code` listens.
 */
function addScript(dir: string, code: string): void {
  writeFileSync(join(dir, 'leak.js'), code);
  editFile(join(dir, 'index.html'), (html) =>
    html.replace('<script', '<script type="module" src="./leak.js"></script><script'),
  );
}

/** Adds a file to the copy that its manifest names as one fetched on demand. */
function nameOnDemand(dir: string, name: string): void {
  writeFileSync(join(dir, name), 'la la la');
  editFile(join(dir, 'game.json'), (json) => JSON.stringify({ ...JSON.parse(json), onDemand: [name] }));
}

/** Runs `code` on each `message` the game sends over the session's port, before it goes. */
function changeSent(dir: string, code: string): void {
  addScript(
    dir,
    `const send = MessagePort.prototype.postMessage;\nMessagePort.prototype.postMessage = function (message) {\n  ${code}\n  send.call(this, message);\n};\n`,
  );
}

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

if (![helloDist, wholeDist].every((dist) => existsSync(join(dist, 'game.json')))) {
  console.error('self-test: build games/hello first (pnpm build)');
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'toheplay-conformance-self-test-'));
const report = join(work, 'report.json');
try {
  for (const [name, fixture] of Object.entries(fixtures)) {
    const dir = join(work, name);
    cpSync(fixture.from ?? helloDist, dir, { recursive: true });
    fixture.breakIt(dir);
    // As a game's build does after any change: the SDK's worker lists the copy's files as they now are. A copy whose
    // worker was removed or replaced on purpose keeps it as it is.
    const worker = join(dir, WORKER_FILE);
    if (existsSync(worker) && readGameWorkerConfig(readFileSync(worker, 'utf8'))) writeGameWorker(dir);
  }
  const dirs = Object.keys(fixtures).map((name) => join(work, name));
  const run = spawnSync(
    process.execPath,
    [
      resolve(kitRoot, 'src/cli.ts'),
      '--tap',
      'hello=#tap',
      '--tap',
      'hello-whole=#tap',
      ...dirs,
      '--',
      'game.spec',
      `--reporter=json,${networkReporter}`,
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
