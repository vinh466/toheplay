// What CI's `ci` workflow runs for a change, as a list of suites, each on a machine of its own (docs/guides/development.md,
// "What CI runs"). A draft pull request gets what its change can break, so that several branches at work at once hear
// back in a few minutes; everything runs before a merge, and on main. Tests: scripts/ci-plan.test.ts.
//
//   node scripts/ci-plan.ts <base>   the plan for what changed since the commit <base>; everything without one
//   DRAFT=true                       only what the change can break
//   REPEAT=5                         each end-to-end test so many times
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELF_TEST_PATHS } from './conformance-plan.ts';

export interface Suite {
  readonly name: string;
  readonly browsers: string;
  readonly run: string;
}

/** A game and what is its own: the scripts of its checks in real browsers, and its end-to-end tests in the hub. */
export interface Game {
  readonly id: string;
  readonly checks: readonly string[];
  readonly specs: readonly string[];
}

const BOTH = 'chromium webkit';
const BROWSERS = ['chromium', 'webkit'] as const;

/** Browsers cannot notice a change of documents. */
const isDocument = (file: string): boolean => /^docs\/|^[^/]+\.md$/.test(file);
const isIn = (file: string, path: string): boolean => file === path || file.startsWith(`${path}/`);

const selfTests = (): Suite[] =>
  BROWSERS.map((browser) => ({
    name: `conformance (self-test ${browser})`,
    browsers: browser,
    run: `pnpm conformance --part self-test -- --project ${browser}`,
  }));

const ofGames = (games: readonly Game[], ids: string): Suite[] => [
  { name: 'conformance (games)', browsers: BOTH, run: `pnpm conformance --part games${ids}` },
  ...games.flatMap(({ id, checks }) =>
    checks.map((check) => ({
      name: `${id} (${check.replace(/^engines:?/, '') || 'engines'})`,
      browsers: BOTH,
      run: `pnpm build && pnpm --filter @toheplay/game-${id} run ${check}`,
    })),
  ),
];

/** `files`: what changed; nothing when that is not known, and then everything runs. */
export function suitesFor(
  files: readonly string[] | undefined,
  isDraft: boolean,
  games: readonly Game[],
  repeat = 1,
): Suite[] {
  const code = files?.filter((file) => !isDocument(file));
  if (code?.length === 0) return [];
  const again = repeat > 1 ? ` --repeat-each ${repeat}` : '';
  const ownerOf = (file: string) =>
    games.find(({ id, specs }) => isIn(file, `games/${id}`) || specs.some((spec) => file === `apps/play/e2e/${spec}`));

  const owners = isDraft ? code?.map(ownerOf) : undefined;
  // A game without a test of its own in the hub is there for the others' tests, so all of them may notice it.
  if (owners?.every((owner) => owner !== undefined && owner.specs.length > 0)) {
    const touched = games.filter((game) => owners.includes(game));
    const specs = touched.flatMap((game) => game.specs).join(' ');
    return [
      ...ofGames(touched, touched.map(({ id }) => ` ${id}`).join('')),
      ...BROWSERS.map((browser) => ({
        name: `e2e (${browser})`,
        browsers: browser,
        run: `pnpm e2e ${specs} --project ${browser}${again}`,
      })),
    ];
  }

  const isKit = !isDraft || !code || code.some((file) => SELF_TEST_PATHS.some((path) => isIn(file, path)));
  return [
    ...(isKit ? selfTests() : []),
    ...ofGames(games, ''),
    ...BROWSERS.flatMap((browser) =>
      [1, 2].map((part) => ({
        name: `e2e (${browser} ${part} of 2)`,
        browsers: browser,
        run: `pnpm e2e --project ${browser} --shard ${part}/2${again}`,
      })),
    ),
  ];
}

/** The repository's games, by their folders. A check of a game is a script `engines`, or its parts `engines:<name>`. */
export function gamesOf(root: string): Game[] {
  const specs = readdirSync(join(root, 'apps/play/e2e')).filter((name) => name.endsWith('.spec.ts'));
  return readdirSync(join(root, 'games'))
    .filter((id) => existsSync(join(root, 'games', id, 'package.json')))
    .sort()
    .map((id) => {
      const { scripts = {} } = JSON.parse(readFileSync(join(root, 'games', id, 'package.json'), 'utf8')) as {
        scripts?: Readonly<Record<string, string>>;
      };
      const parts = Object.keys(scripts).filter((name) => name.startsWith('engines:'));
      return {
        id,
        checks: parts.length > 0 ? parts : 'engines' in scripts ? ['engines'] : [],
        specs: specs.filter((name) => name === `${id}.spec.ts` || name.startsWith(`${id}-`)),
      };
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const base = process.argv[2];
  let files: string[] | undefined;
  if (base) {
    const { status, stdout, stderr } = spawnSync('git', ['diff', '--name-only', base, 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    });
    if (status !== 0) throw new Error(`git cannot compare with ${base}: ${stderr}`);
    files = stdout.split('\n').filter(Boolean);
  }
  const suites = suitesFor(files, process.env.DRAFT === 'true', gamesOf(root), Number(process.env.REPEAT || 1));
  console.log(`${files?.length ?? 'all'} files\n${suites.map(({ name, run }) => `${name}: ${run}`).join('\n')}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `suites=${JSON.stringify(suites)}\n`);
}
