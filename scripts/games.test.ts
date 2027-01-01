// node --test scripts/games.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { savesAt } from './conformance-plan.ts';
import { gameOrigins, gamesIn, knownGames, writtenFiles } from './games.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function repository(manifests: Readonly<Record<string, object | undefined>>): string {
  const folder = mkdtempSync(join(tmpdir(), 'toheplay-games-'));
  for (const [name, manifest] of Object.entries(manifests)) {
    mkdirSync(join(folder, 'games', name), { recursive: true });
    if (manifest) writeFileSync(join(folder, 'games', name, 'game.json'), JSON.stringify(manifest));
  }
  return folder;
}

test('a folder with a game.json is a game, and gives its budget and its origin', (t) => {
  const folder = repository({
    towers: { id: 'towers', version: '1.2.0', entry: 'index.html', budgets: { saveBytes: 200000 } },
    cards: { id: 'cards', version: '0.1.0', entry: 'play.html' },
    drafts: undefined,
  });
  t.after(() => rmSync(folder, { recursive: true }));
  const games = gamesIn(folder);
  assert.deepEqual(games, [
    { id: 'cards', version: '0.1.0', entry: 'play.html', saveBytes: undefined },
    { id: 'towers', version: '1.2.0', entry: 'index.html', saveBytes: 200000 },
  ]);
  assert.equal(knownGames(games), 'cards,towers:200000');
  assert.equal(
    gameOrigins(games, 'http://uat.toheplay.localhost:7600'),
    'http://game-cards.uat.toheplay.localhost:7600 http://game-towers.uat.toheplay.localhost:7600',
  );
});

test("a game under another name than its folder's is refused", (t) => {
  const folder = repository({ towers: { id: 'tower', version: '1.0.0', entry: 'index.html' } });
  t.after(() => rmSync(folder, { recursive: true }));
  assert.throws(() => gamesIn(folder), /games\/towers\/game\.json has the id "tower"/);
});

test('the files that cannot read the folder of games name every game', () => {
  const stale = [...writtenFiles(root)].filter(([file, text]) => read(file) !== text).map(([file]) => file);
  assert.deepEqual(stale, [], `out of date: ${stale.join(', ')}. Run: node scripts/games.ts --write`);
});

test('what is written for more games is one host a line, and nothing else of the file moves', (t) => {
  const more = repository({ cards: { id: 'cards', version: '1.0.0', entry: 'a.html' }, towers: { id: 'towers' } });
  t.after(() => rmSync(more, { recursive: true }));
  for (const file of writtenFiles(root).keys()) {
    mkdirSync(dirname(join(more, file)), { recursive: true });
    writeFileSync(join(more, file), read(file));
  }
  const files = writtenFiles(more);
  assert.match(files.get('.env.example') ?? '', /^TOHE_KNOWN_GAMES=cards,towers$/m);
  const values = files.get('deploy/cluster/values.yaml') ?? '';
  assert.match(
    values,
    /hosts:\n {10}- game-cards\.toheplay\.localhost\n {10}- game-towers\.toheplay\.localhost\n {8}secret/,
  );
  assert.equal(
    values.replaceAll(/^.*(knownGames|- game-).*\n/gm, ''),
    read('deploy/cluster/values.yaml').replaceAll(/^.*(knownGames|- game-).*\n/gm, ''),
  );
});

test('every game that saves says what to tap', () => {
  const silent = gamesIn(root).flatMap(({ id }) => {
    try {
      savesAt(root, join('games', id));
      return [];
    } catch (error) {
      return [(error as Error).message];
    }
  });
  assert.deepEqual(silent, []);
});
