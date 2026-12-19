import { describe, expect, it } from 'vitest';
import { bandFor, bandLetter, coverUrl } from '../src/shelf.ts';

describe('the shelf card (look §5)', () => {
  it('picks the band from the sum of the id code units, modulo 4', () => {
    // "hello": 104 + 101 + 108 + 108 + 111 = 532, 532 mod 4 = 0.
    expect(bandFor('hello')).toBe('clay');
    expect(bandFor('a')).toBe('turmeric'); // 97 mod 4 = 1
    expect(bandFor('b')).toBe('leaf'); // 98 mod 4 = 2
    expect(bandFor('c')).toBe('indigo'); // 99 mod 4 = 3
  });

  it('shows the first character of the title, upper case, Vietnamese letters included', () => {
    expect(bandLetter('xin chào')).toBe('X');
    expect(bandLetter('đố vui')).toBe('Đ');
    expect(bandLetter('  ô ăn quan')).toBe('Ô');
  });

  it("finds the cover in the game's folder on its own origin", () => {
    expect(coverUrl({ version: '0.2.0', cover: 'cover.svg' }, 'https://game-hello.toheplay.vn')).toBe(
      'https://game-hello.toheplay.vn/0.2.0/cover.svg',
    );
    expect(coverUrl({ version: '0.2.0' }, 'https://game-hello.toheplay.vn')).toBeUndefined();
  });
});
