import { describe, expect, it } from 'vitest';
import type { HubGame } from '../src/hub-game.ts';
import { pictureUrl, playedLine, shelve, tileLetter } from '../src/shelf.ts';

const game = (id: string) => ({ id }) as HubGame;

describe('the shelf (look §5)', () => {
  it('shows the first character of the title, upper case, Vietnamese letters included', () => {
    expect(tileLetter('xin chào')).toBe('X');
    expect(tileLetter('đố vui')).toBe('Đ');
    expect(tileLetter('  ô ăn quan')).toBe('Ô');
  });

  it("finds a picture in the game's folder on its own origin", () => {
    const origin = 'https://game-hello.toheplay.vn';
    expect(pictureUrl({ version: '0.2.0' }, 'cover.svg', origin)).toBe(`${origin}/0.2.0/cover.svg`);
    expect(pictureUrl({ version: '0.2.0' }, undefined, origin)).toBeUndefined();
  });

  it('puts the last game played first, and those never played after, in their own order', () => {
    const records = [
      { gameId: 'b', updatedAt: 10 },
      { gameId: 'd', updatedAt: 20 },
      { gameId: 'gone', updatedAt: 30 },
    ];
    expect(shelve(['a', 'b', 'c', 'd'].map(game), records).map((each) => each.game.id)).toEqual(['d', 'b', 'a', 'c']);
  });

  it('gives the stage to a game with a poster when nothing was played yet', () => {
    const dressed = { id: 'b', poster: 'poster.webp' } as HubGame;
    expect(shelve([game('a'), dressed, game('c')], []).map((each) => each.game.id)).toEqual(['b', 'a', 'c']);
  });

  it('counts days by the calendar, not by hours', () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
    expect(playedLine(at(28, 1), at(28, 23))).toBe('Played today');
    expect(playedLine(at(27, 23), at(28, 1))).toBe('Played yesterday');
    expect(playedLine(at(20, 12), at(28, 9))).toBe('Played 8 days ago');
    // A device whose clock went back never shows a day to come.
    expect(playedLine(at(28, 12), at(27, 12))).toBe('Played today');
  });
});
