// node --test scripts/new-game.test.ts
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gamesIn, writtenFiles } from './games.ts';
import { hueOf, newGame } from './new-game.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAME = { id: 'light-up', vi: 'Thắp <sáng>', en: 'Light "up"', today: '2027-01-01' };

/** As much of the repository as a new game touches. */
function repository(t: { after(done: () => void): void }): string {
  const copy = mkdtempSync(join(tmpdir(), 'toheplay-new-game-'));
  t.after(() => rmSync(copy, { recursive: true }));
  const filter = (from: string) => !['node_modules', 'dist', '.turbo'].includes(basename(from));
  for (const path of [
    'templates/game',
    'docs/templates/game.md',
    'games/hello/game.json',
    ...writtenFiles(root).keys(),
  ]) {
    mkdirSync(dirname(join(copy, path)), { recursive: true });
    cpSync(join(root, path), join(copy, path), { recursive: true, filter });
  }
  mkdirSync(join(copy, 'docs/product/games'), { recursive: true });
  return copy;
}

test('a new game is the template under its own name, and every list has it', (t) => {
  const copy = repository(t);
  const wrote = newGame(copy, GAME);
  assert.deepEqual(wrote.slice(0, 2), ['games/light-up/', 'docs/product/games/light-up.md']);
  assert.deepEqual(
    gamesIn(copy).map(({ id }) => id),
    ['hello', 'light-up'],
  );
  for (const [file, text] of writtenFiles(copy)) assert.equal(readFileSync(join(copy, file), 'utf8'), text, file);
  const manifest = JSON.parse(readFileSync(join(copy, 'games/light-up/game.json'), 'utf8'));
  assert.deepEqual([manifest.id, manifest.title], ['light-up', { vi: GAME.vi, en: GAME.en }]);
  const left = readdirSync(join(copy, 'games/light-up'), { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name))
    .filter((file) => /game-template|templates\/|"template"/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(left, []);
  assert.doesNotMatch(readFileSync(join(copy, 'docs/product/games/light-up.md'), 'utf8'), /<game-id>|name>|YYYY/);
});

test('what cannot be a game is refused, and writes nothing', (t) => {
  const copy = repository(t);
  const before = readdirSync(copy, { recursive: true }).length;
  for (const id of ['', 'Light', '2048', 'a--b', '../out', 'x'.repeat(33)])
    assert.throws(() => newGame(copy, { ...GAME, id }), /is no id/);
  assert.throws(() => newGame(copy, { ...GAME, id: 'hello' }), /games\/hello is there already/);
  assert.throws(() => newGame(copy, { ...GAME, en: ' ' }), /a name in both languages/);
  assert.throws(() => newGame(copy, { ...GAME, hue: 400 }), /--hue/);
  assert.equal(readdirSync(copy, { recursive: true }).length, before);
});

test('a hue keeps away from the amber of what is lit', () => {
  for (const id of ['memory', 'towers', 'cards', 'a', 'light-up']) {
    assert.equal(hueOf(id), hueOf(id));
    assert.ok(Math.abs(hueOf(id) - 75) > 40, `${id}: ${hueOf(id)}`);
  }
});
