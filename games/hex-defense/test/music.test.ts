// The files of the music, as far as Node can tell: their length and their size. Whether they go round is asked of browsers
// (listening.ts); how they are played is the kit's (packages/game-ui/test/recorded.test.ts).
import { readFileSync } from 'node:fs';
import { LEAD_S } from '@toheplay/game-ui';
import { describe, expect, it } from 'vitest';
import credits from '../assets/credits.json' with { type: 'json' };
import { LOOPS } from '../client/sound/loops.ts';
import { HOURS } from '../rules/level.ts';
import { roundOf } from '../tools/bake-music.ts';
import { ROUNDS } from '../tools/music.ts';

const BYTES_A_SECOND = 64_000 / 8;

describe('the music', () => {
  it.each(HOURS)('of %s holds its round and a little more, and has its credit', (hour) => {
    const { file, lasts } = LOOPS[hour];
    const seconds = readFileSync(file).length / BYTES_A_SECOND;
    expect(seconds).toBeGreaterThan(lasts + 2 * LEAD_S - 0.01);
    expect(seconds).toBeLessThan(lasts + 2 * LEAD_S + 0.2);
    // Whole samples at both rates phones play at, or it would slip a little with every round.
    for (const rate of [44_100, 48_000]) expect(Math.abs(lasts * rate - Math.round(lasts * rate))).toBeLessThan(1e-6);
    expect(credits.flatMap(({ files }) => Object.keys(files))).toContain(ROUNDS[hour].file);
  });

  it('leaves room for the sounds to come', () => {
    const bytes = HOURS.reduce((sum, hour) => sum + readFileSync(LOOPS[hour].file).length, 0);
    expect(bytes).toBeLessThan(1_100_000);
  });

  it('is cut so that every place is the same a round later, and the end becomes what comes before the beginning', () => {
    const rate = 44_100;
    const piece = Float32Array.from({ length: 12 * rate }, (_, i) => i / (12 * rate));
    const round = roundOf(piece, 3, 6);
    expect(round.length).toBe(Math.round((6 + 2 * LEAD_S) * rate));
    for (let i = 0; i < 2 * LEAD_S * rate - 1; i += 97) expect(round[i]).toBe(round[i + 6 * rate]);
    expect(round[0]).toBeCloseTo(3 / 12, 4);
    expect(round[6 * rate - 1], 'just before the beginning').toBeCloseTo(3 / 12, 3);
    expect(() => roundOf(piece, 0.5, 6)).toThrow();
    expect(() => roundOf(piece, 8, 6)).toThrow();
  });
});
