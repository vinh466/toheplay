import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { gameEntries } from '../src/content/games/index.ts';
import { type GameEntry, loadGames } from '../src/lib/games.ts';

const fixtures = fileURLToPath(new URL('./fixtures/games/', import.meta.url));
const repoGames = fileURLToPath(new URL('../../../games/', import.meta.url));

function entry(id: string, overrides: Partial<GameEntry> = {}): GameEntry {
  return { id, hook: 'Một câu.', howToPlay: ['Chạm.'], ...overrides };
}

describe('loadGames', () => {
  it('joins an entry with its validated manifest', () => {
    const [game] = loadGames([entry('hello')], fixtures);
    expect(game?.manifest.id).toBe('hello');
    expect(game?.manifest.title.vi).toBe('Xin chào');
  });

  it('fails when the manifest id differs from the entry', () => {
    expect(() => loadGames([entry('other')], fixtures)).toThrow(
      'site: the content entry "other" and its manifest (id "not-other") disagree',
    );
  });

  it('fails when the manifest is missing', () => {
    expect(() => loadGames([entry('absent')], fixtures)).toThrow(/content entry "absent" has no manifest/);
  });

  it('fails when the manifest breaks the Game Contract', () => {
    expect(() => loadGames([entry('broken')], fixtures)).toThrow(/manifest .*broken.*game\.json is invalid: version/);
  });

  it('fails on two entries for one game', () => {
    expect(() => loadGames([entry('hello'), entry('hello')], fixtures)).toThrow(/two content entries/);
  });

  it.each([[[]], [['1', '2', '3', '4']]])('fails on %j how-to-play lines', (howToPlay) => {
    expect(() => loadGames([entry('hello', { howToPlay })], fixtures)).toThrow(/how-to-play lines, not 1 to 3/);
  });

  it('fails on an empty hook', () => {
    expect(() => loadGames([entry('hello', { hook: ' ' })], fixtures)).toThrow(/empty hook/);
  });

  it('accepts every content entry of this site against the games in the repository', () => {
    expect(loadGames(gameEntries, repoGames).map((game) => game.entry.id)).toEqual(['hello']);
  });
});
