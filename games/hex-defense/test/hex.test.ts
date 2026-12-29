import { describe, expect, it } from 'vitest';
import { toHex, toWorld } from '../client/scene/place.ts';
import { FIRST_LEVEL } from '../content/levels.ts';
import { DIRECTIONS, fromOffset, hexDistance, lengthSquared, toOffset, UNIT } from '../rules/hex.ts';
import { roadPoint } from '../rules/map.ts';
import { CROSSROADS } from './known.ts';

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
    for (const cell of FIRST_LEVEL.map.cells) {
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
  const levels = [FIRST_LEVEL, CROSSROADS];

  it('a cell has one column and one row, and back', () => {
    for (const cell of CROSSROADS.map.cells) expect(fromOffset(...toOffset(cell))).toEqual({ q: cell.q, r: cell.r });
  });

  it('has roads of neighbours from a gate to the one keep', () => {
    for (const { map } of levels) {
      for (const { cells, length } of map.roads) {
        for (const [i, cell] of cells.slice(1).entries()) expect(hexDistance(cells[i] as typeof cell, cell)).toBe(1);
        expect(length).toBe((cells.length - 1) * UNIT);
        expect(cells.at(-1)).toEqual(map.keep);
      }
      for (const { q, r, roads } of map.gates) {
        for (const road of roads) expect(map.roads[road]?.cells[0]).toEqual({ q, r });
      }
    }
  });

  it('walks each road in whole numbers, from its first cell to its last', () => {
    for (const road of levels.flatMap(({ map }) => map.roads)) {
      const [first, last] = [road.cells[0], road.cells.at(-1)] as [(typeof road.cells)[0], (typeof road.cells)[0]];
      expect(roadPoint(road, 0)).toEqual({ q: first.q * UNIT, r: first.r * UNIT });
      expect(roadPoint(road, road.length)).toEqual({ q: last.q * UNIT, r: last.r * UNIT });
      for (let at = 0; at <= road.length; at += 37) {
        const { q, r } = roadPoint(road, at);
        expect(Number.isInteger(q) && Number.isInteger(r)).toBe(true);
      }
    }
  });
});
