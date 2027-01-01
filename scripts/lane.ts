// `pnpm check-lane <recipe> <name>`: whether what changed is what the recipe may touch (packet easy-to-extend, E6). Each page
// in docs/guides/recipes/ ends with its lane, a fenced block of paths; `<word>` in one stands for the name of what is
// built. Compared is all that differs from `main`, or from the commit after `--since`: committed or not, new and gone.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';

const root = join(import.meta.dirname, '..');
const FOLDER = join(root, 'docs/guides/recipes');
export const RECIPES: readonly string[] = readdirSync(FOLDER)
  .filter((file) => file.endsWith('.md'))
  .map((file) => file.slice(0, -3))
  .sort();

/** The paths of a page's lane, as globs, for what is called `name`. */
export function laneIn(page: string, name: string): string[] {
  const block = /^```lane\n([\s\S]*?)^```$/m.exec(page)?.[1];
  if (!block) throw new Error('the page has no lane: a block that begins with ```lane');
  return block
    .split('\n')
    .map((line) => line.trim().replaceAll(/<[^>]+>/g, name))
    .filter((line) => line !== '');
}
export const laneOf = (recipe: string, name: string): string[] =>
  laneIn(readFileSync(join(FOLDER, `${recipe}.md`), 'utf8'), name);

export const outside = (lane: readonly string[], changed: readonly string[]): string[] =>
  changed.filter((path) => !lane.some((glob) => matchesGlob(path, glob)));

function git(...args: string[]): string[] {
  const { status, stdout, stderr } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (status !== 0) throw new Error(`git ${args[0]}: ${stderr.trim()}`);
  return stdout.split('\0').filter((path) => path !== '');
}
/** All that differs from a commit, without git's own guess at what was renamed: both names count. */
const changedSince = (commit: string): string[] => [
  ...git('diff', '--name-only', '--no-renames', '-z', commit),
  ...git('ls-files', '--others', '--exclude-standard', '-z'),
];

if (import.meta.main) {
  const [recipe = '', name = '', flag, since] = process.argv.slice(2);
  if (
    !RECIPES.includes(recipe) ||
    !/^[a-z][a-z0-9-]*$/.test(name) ||
    (flag !== undefined && (flag !== '--since' || !since))
  ) {
    console.error(`usage: pnpm check-lane <recipe> <name> [--since <commit>], the recipe one of ${RECIPES.join(', ')}`);
    process.exit(2);
  }
  const base = since ?? git('merge-base', 'HEAD', 'origin/main')[0]?.trim() ?? 'main';
  const changed = changedSince(base);
  const strays = outside(laneOf(recipe, name), changed);
  const gone = (path: string) => (existsSync(join(root, path)) ? '' : ' (deleted)');
  if (strays.length > 0) {
    console.log(`lane: ${strays.length} of ${changed.length} changed files are not in the lane of ${recipe} ${name}:`);
    for (const path of strays) console.log(`  ${path}${gone(path)}`);
    console.log('lane: undo them. If the work cannot be done without one, stop and say why: the base lacks something.');
    process.exitCode = 1;
  } else console.log(`lane: all ${changed.length} changed files are in the lane of ${recipe} ${name}`);
}
