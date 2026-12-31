// node --test scripts/games.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gameHost, gameOrigins, gamesIn, knownGames } from './games.ts';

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

// The places that name each game by hand. A game missing in one would be built and shown, and then not open or not save
// there; the message says which and where.
const games = gamesIn(root);
const wanted = knownGames(games).split(',');

/** Fails with the entries `place` lacks, and those it has for no game. */
function holds(place: string, found: readonly string[], expected: readonly string[] = wanted): void {
  const missing = expected.filter((entry) => !found.includes(entry));
  const unknown = found.filter((entry) => !expected.includes(entry));
  assert.ok(missing.length === 0, `${place} lacks ${missing.join(', ')}`);
  assert.ok(unknown.length === 0, `${place} names ${unknown.join(', ')}, which games/ does not have`);
}

/** The list a file has on the one line that `pattern` finds. */
function listIn(path: string, pattern: RegExp): string[] {
  const list = pattern.exec(read(path))?.[1];
  assert.ok(list, `${path} has no line like ${pattern}`);
  return list.split(',').map((entry) => entry.trim().replaceAll("'", ''));
}

test("the chart's values name every game", () => {
  for (const path of ['deploy/helm/toheplay/ci/values.yaml', 'deploy/cluster/values.yaml']) {
    holds(`knownGames of ${path}`, listIn(path, /^knownGames: (.+)$/m));
  }
  const hosts = games.map(({ id }) => gameHost(id, 'toheplay.localhost'));
  holds(
    'the TLS hosts of deploy/cluster/values.yaml',
    listIn('deploy/cluster/values.yaml', /hosts: \[(game-.+)\]/),
    hosts,
  );
});

test('the dev settings and the suites name every game', () => {
  holds('TOHE_KNOWN_GAMES of .env.example', listIn('.env.example', /^TOHE_KNOWN_GAMES=(.+)$/m));
  const ids = games.map(({ id }) => id);
  holds(
    'DEPLOYED_GAMES of apps/play/e2e/harness.ts',
    listIn('apps/play/e2e/harness.ts', /DEPLOYED_GAMES = \[(.+)\]/),
    ids,
  );
});

test('conformance knows what to tap in every game that saves', () => {
  const taps = /const TAPS[^{]*\{([^}]*)\}/.exec(read('scripts/conformance.ts'))?.[1] ?? '';
  const named = [...taps.matchAll(/^\s*'?([a-z0-9-]+)'?:/gm)].map((match) => match[1]);
  const saving = games.filter(({ id }) => {
    const { capabilities } = JSON.parse(read(`games/${id}/game.json`)) as { capabilities: string[] };
    return capabilities.includes('save');
  });
  // It may name more: a game's variants, which only tests use.
  const missing = saving.map(({ id }) => id).filter((id) => !named.includes(id));
  assert.ok(missing.length === 0, `TAPS of scripts/conformance.ts lacks ${missing.join(', ')}`);
});
