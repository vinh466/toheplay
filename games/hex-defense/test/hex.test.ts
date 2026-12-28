import { describe, expect, it } from 'vitest';
import { toHex, toWorld } from '../client/place.ts';
import { FIRST_MAP } from '../content/maps.ts';
import { DIRECTIONS, hexDistance, lengthSquared, UNIT } from '../rules/hex.ts';
import { parseMap, roadPoint } from '../rules/map.ts';

describe('hexagons', () => {
  it('every neighbour is one cell away, exactly', () => {
    for (const { q, r } of DIRECTIONS) {
      expect(hexDistance({ q: 0, r: 0 }, { q, r })).toBe(1);
      expect(lengthSquared(q * UNIT, r * UNIT)).toBe(UNIT * UNIT);
    }
  });

  it("the rules' distance is the picture's distance", () => {
    for (const [q, r] of [
      [3, -1],
      [-2, 5],
      [4, 4],
    ] as const) {
      const { x, z } = toWorld(q, r);
      expect(Math.hypot(x, z) / Math.sqrt(3)).toBeCloseTo(Math.sqrt(lengthSquared(q, r)), 10);
    }
  });

  it('a point of the ground belongs to the cell it is in', () => {
    for (const cell of FIRST_MAP.cells) {
      const { x, z } = toWorld(cell.q, cell.r);
      for (const [dx, dz] of [
        [0, 0],
        [0.7, 0],
        [-0.7, 0.2],
        [0, 0.85],
        [0.3, -0.7],
      ] as const) {
        expect(toHex(x + dx, z + dz)).toEqual({ q: cell.q, r: cell.r });
      }
    }
  });
});

describe('a map', () => {
  it('has a road of neighbours from the gate to the keep, and room for towers', () => {
    const { road, cells, length } = FIRST_MAP;
    for (let i = 1; i < road.length; i++) {
      expect(hexDistance(road[i - 1] as (typeof road)[0], road[i] as (typeof road)[0])).toBe(1);
    }
    expect(length).toBe((road.length - 1) * UNIT);
    expect(cells.filter((cell) => cell.ground === 'grass').length).toBeGreaterThan(40);
  });

  it('walks the road in whole numbers, from its first cell to its last', () => {
    const { road, length } = FIRST_MAP;
    const [first, last] = [road[0], road.at(-1)] as [(typeof road)[0], (typeof road)[0]];
    expect(roadPoint(FIRST_MAP, 0)).toEqual({ q: first.q * UNIT, r: first.r * UNIT });
    expect(roadPoint(FIRST_MAP, length)).toEqual({ q: last.q * UNIT, r: last.r * UNIT });
    for (let at = 0; at <= length; at += 37) {
      const { q, r } = roadPoint(FIRST_MAP, at);
      expect(Number.isInteger(q) && Number.isInteger(r)).toBe(true);
    }
  });

  it('refuses a road that splits, stops or lies apart, and a mark it does not know', () => {
    expect(() => parseMap('split', 'S # #\n # . .\n. . E')).toThrow(/ways on/);
    expect(() => parseMap('stops', 'S # .\n . . .\n. . E')).toThrow(/0 ways on/);
    expect(() => parseMap('apart', 'S E . .\n . . . .\n. . . #')).toThrow(/not on the road/);
    expect(() => parseMap('mark', 'S E x')).toThrow(/not a ground/);
    expect(() => parseMap('no end', 'S # #')).toThrow(/one S and one E/);
  });
});
