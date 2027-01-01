// pnpm new-game <id> --vi "<Vietnamese name>" --en "<English name>" [--hue 0-360]
//
// Begins a game: a copy of templates/game, which is a whole small game that saves, pauses and speaks both languages,
// under the new name. It writes the folder, the game's page under docs/, and the three files that cannot read the folder
// of games (games.ts); nothing else of the repository names a game. What comes next is in the recipe it prints.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { writtenFiles } from './games.ts';

export interface NewGame {
  readonly id: string;
  readonly vi: string;
  readonly en: string;
  /** The one number the game's colours follow (packages/game-ui/soft.css). */
  readonly hue?: number;
  /** Today, `YYYY-MM-DD`, for its page. */
  readonly today: string;
}

/** What a build or an install leaves in the template's folder. */
const NOT_COPIED = new Set(['node_modules', 'dist', '.turbo']);
/** None of them near the amber of what is lit. */
const HUES = [20, 160, 200, 235, 275, 310, 345];

/** A game without a hue gets one by its name: always the same, and seldom its neighbour's. */
export const hueOf = (id: string): number =>
  HUES[[...id].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % HUES.length] as number;

const escapeXml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Writes the game's files; the paths it wrote, from the root. */
export function newGame(root: string, { id, vi, en, hue = hueOf(id), today }: NewGame): string[] {
  const folder = join('games', id);
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || id.length > 32) {
    throw new Error(`"${id}" is no id: small letters, numbers and single dashes, a letter first, 32 at most`);
  }
  if (existsSync(join(root, folder))) throw new Error(`${folder} is there already`);
  if (!vi.trim() || !en.trim()) throw new Error('a game has a name in both languages: --vi "…" --en "…"');
  if (!Number.isInteger(hue) || hue < 0 || hue > 360) throw new Error(`--hue is a whole number from 0 to 360`);
  cpSync(join(root, 'templates/game'), join(root, folder), {
    recursive: true,
    filter: (from) => !NOT_COPIED.has(basename(from)),
  });

  /** Changes one place of one file, which must be there: a template that moved on is an error, not a half game. */
  const change = (file: string, find: RegExp, by: string) => {
    const path = join(root, folder, file);
    const text = readFileSync(path, 'utf8');
    if (!find.test(text)) throw new Error(`templates/game/${file} has nothing like ${find}`);
    writeFileSync(
      path,
      text.replace(find, () => by),
    );
  };
  change('package.json', /"@toheplay\/game-template"/, `"@toheplay/game-${id}"`);
  change('game.json', /"id": "template"/, `"id": "${id}"`);
  change('game.json', /"title": \{.*\}/, `"title": { "vi": ${JSON.stringify(vi)}, "en": ${JSON.stringify(en)} }`);
  change('client/style.css', /--hue: \d+;/, `--hue: ${hue};`);
  change('client/cover.svg', /--hue: \d+;/, `--hue: ${hue};`);
  change('client/cover.svg', /<title>.*<\/title>/, `<title>${escapeXml(vi)}</title>`);

  const page = join('docs/product/games', `${id}.md`);
  const blank = readFileSync(join(root, 'docs/templates/game.md'), 'utf8');
  writeFileSync(
    join(root, page),
    blank
      .replaceAll('<game-id>', id)
      .replaceAll('<Vietnamese name>', vi)
      .replaceAll('<English name>', en)
      .replace('YYYY-MM-DD', today),
  );
  const lists = [...writtenFiles(root)].filter(([file, text]) => {
    if (readFileSync(join(root, file), 'utf8') === text) return false;
    writeFileSync(join(root, file), text);
    return true;
  });
  return [`${folder}/`, page, ...lists.map(([file]) => file)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { vi: { type: 'string' }, en: { type: 'string' }, hue: { type: 'string' } },
    });
    const [id, ...more] = positionals;
    if (!id || more.length > 0) throw new Error('usage: pnpm new-game <id> --vi "<tên>" --en "<name>" [--hue 0-360]');
    const wrote = newGame(root, {
      id,
      vi: values.vi ?? '',
      en: values.en ?? '',
      today: new Date().toLocaleDateString('sv'),
      ...(values.hue === undefined ? {} : { hue: Number(values.hue) }),
    });
    console.log(`new-game: wrote ${wrote.join(', ')}`);
    // Links the new package, every version it needs is there already; and builds what its tests stand on.
    for (const args of [
      ['install', '--offline'],
      ['exec', 'turbo', 'run', 'build', '--filter=./packages/*'],
    ]) {
      const { status } = spawnSync('pnpm', args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
      if (status !== 0)
        throw new Error(`the files are there, but "pnpm ${args.join(' ')}" failed: run it and read why`);
    }
    console.log(`new-game: ${id} plays already. See it: pnpm dev, then pnpm agent dev open ${id} shot`);
    console.log('new-game: what to change, in which order: docs/guides/recipes/a-new-game.md');
  } catch (error) {
    console.error(`new-game: ${(error as Error).message}`);
    process.exit(1);
  }
}
