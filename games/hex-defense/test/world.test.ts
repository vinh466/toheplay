// The land of every map there is: no hole, no step in a road, the right piece on every cell, and water around it.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boundsOf } from '../client/scene/camera.ts';
import { dress } from '../client/scene/dress.ts';
import { buildBlock, buildLand, shadesOf, withIslets } from '../client/scene/land.ts';
import { COLUMNS, columnOf, createPalette, packColumn, ROWS } from '../client/scene/paints.ts';
import { loadPieces, standIns } from '../client/scene/pieces.ts';
import { alongRoad, RISE, SEA, surfaceAt, toHex, toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { tileOf } from '../client/scene/tiles.ts';
import { DEEP, shoreOf } from '../client/scene/water.ts';
import { DIRECTIONS, hexDistance, hexKey, UNIT } from '../rules/hex.ts';
import { roadSides } from '../rules/land.ts';
import { HOURS, SEASONS } from '../rules/level.ts';
import { BAKED } from '../tools/bake.ts';
import { PIECES } from '../tools/pieces.ts';
import { levelOn } from './lands.ts';
import { holes, topsOf } from './seen.ts';
import { sketches } from './sketches.ts';

const file = readFileSync(BAKED);
const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
const real = await readPieces(bytes);
const LANDS = sketches().map(({ name, map }) => ({ name: name.replace('.json', ''), map: levelOn(map).map }));

afterEach(() => void vi.unstubAllGlobals());

describe.each(LANDS)('the land of $name', ({ map }) => {
  const scenery = withIslets(map);
  // Bare, for a tree could stand before a hole; as could the keep and the gates.
  const cells = scenery.cells.map((cell) =>
    cell.ground === 'tree' || cell.ground === 'rock' ? { ...cell, ground: 'grass' as const } : cell,
  );
  const bare = { cells, byKey: new Map(cells.map((cell) => [hexKey(cell), cell])) };
  const squares = buildLand(map, bare, real);
  const ends = [map.keep, ...map.gates];

  it('has no hole in its ground, near and far', () => {
    /** A beach leaves some of its cell to the sea, and a river is the sea's water. */
    const inland = (x: number, z: number) => {
      const { q, r } = toHex(x, z);
      return [{ q: 0, r: 0 }, ...DIRECTIONS].every((side) => {
        const cell = bare.byKey.get(hexKey({ q: q + side.q, r: r + side.r }));
        return cell !== undefined && !cell.bridge && !cell.river;
      });
    };
    // What stands on the road's ends is no ground.
    const seen = (shapes: Parameters<typeof holes>[0]) =>
      holes(shapes, inland)
        .filter(({ x, z }) => ends.every((end) => hexDistance(toHex(x, z), end) > 1))
        .slice(0, 5);
    expect(seen(squares.map(({ near }) => near)), 'near').toEqual([]);
    expect(seen(squares.map(({ far }) => far)), 'far').toEqual([]);
  });

  it('has a road without a step, up slopes and over bridges', () => {
    for (const road of map.roads) {
      let last = alongRoad(map, road, 0);
      for (let at = 16; at <= road.length; at += 16) {
        const next = alongRoad(map, road, at);
        // The steepest slope climbs two steps in one cell, twice as steeply at its foot.
        expect(Math.abs(next.y - last.y), `${at}`).toBeLessThan((4 * RISE * 16) / UNIT + 0.012);
        last = next;
      }
      for (const [i, cell] of road.cells.entries()) {
        const { x, y, z } = alongRoad(map, road, Math.min(i * UNIT, road.length));
        expect(hexKey(toHex(x, z))).toBe(hexKey(cell));
        expect(y).toBeCloseTo(surfaceAt(map, cell), 5);
      }
    }
  });

  it('is drawn as high as everything on it stands, with roads and rivers open to the right sides', () => {
    const roads = roadSides(map.roads);
    for (const shape of ['near', 'far'] as const) {
      const top = topsOf(squares.map((square) => square[shape]));
      for (const cell of map.cells) {
        if (cell.ground !== 'road' && cell.ground !== 'river') continue;
        if (ends.some((end) => hexDistance(cell, end) < 2)) continue;
        const { x, z } = toWorld(cell.q, cell.r);
        const road = roads.get(hexKey(cell)) ?? 0;
        const what = `${shape} ${hexKey(cell)}`;
        if (road) expect(Math.abs(top(x, z) - surfaceAt(map, cell)), what).toBeLessThan(0.05);
        for (const [direction, step] of DIRECTIONS.entries()) {
          const [isRoad, isRiver] = [road, cell.river].map((sides) => ((sides >> direction) & 1) === 1);
          for (const away of [0.15, 0.3, 0.4]) {
            const at = { q: cell.q + step.q * away, r: cell.r + step.r * away };
            const side = toWorld(at.q, at.r);
            const [drawn, stands] = [top(side.x, side.z), surfaceAt(map, at)];
            if (isRoad) expect(Math.abs(drawn - stands), `${what} road ${direction}`).toBeLessThan(0.04);
            else if (isRiver) expect(drawn, `${what} river ${direction}`).toBeLessThan(SEA);
            // No road and no river: the bank is as high as the grass beside it. A deck ends at its rails.
            else if (away === 0.4 && !cell.slope && !cell.bridge)
              expect(drawn, `${what} bank ${direction}`).toBeCloseTo(cell.height * RISE, 2);
          }
        }
      }
    }
  });

  it('has its keep and its gates', () => {
    for (const shape of ['near', 'far'] as const) {
      const top = topsOf(squares.map((square) => square[shape]));
      const highest = (cell: (typeof ends)[number]) => {
        const { x, z } = toWorld(cell.q, cell.r);
        const spots = Array.from({ length: 81 }, (_, i) =>
          top(x + ((i % 9) - 4) * 0.1, z + (Math.floor(i / 9) - 4) * 0.1),
        );
        return Math.max(...spots) - surfaceAt(map, cell);
      };
      expect(highest(map.keep), `${shape} keep`).toBeGreaterThan(2);
      for (const gate of map.gates) expect(highest(gate), `${shape} gate`).toBeGreaterThan(1);
    }
  });

  it('has a piece for every road, river and slope', () => {
    const roads = roadSides(map.roads);
    for (const cell of map.cells) {
      if (cell.bridge) continue;
      const road = roads.get(hexKey(cell)) ?? 0;
      const { name } = tileOf(scenery, cell, road, 0);
      if (road && cell.river) expect(name).toMatch(/^river_crossing/);
      else if (cell.river) expect(name).toMatch(/^river/);
      else if (cell.slope) expect(name).toMatch(/^road_A_sloped/);
      else if (road) expect(name).toMatch(road === 63 ? /^road_L$/ : /^road_[A-KM]$/);
      else expect(name).toMatch(/^(grass|coast_[A-D])$/);
    }
  });

  it('has its islets apart from it, and the sea deep between and all around', () => {
    const own = new Set(map.cells.map(hexKey));
    const islets = scenery.cells.filter((cell) => !own.has(hexKey(cell)));
    for (const islet of islets) {
      expect(Math.min(...map.cells.map((cell) => hexDistance(cell, islet)))).toBeGreaterThanOrEqual(3);
    }
    const { dots, wide, high } = shoreOf(scenery, real, boundsOf(map));
    const edge = [...dots.slice(0, wide), ...dots.slice(wide * (high - 1))];
    expect(Math.min(...edge)).toBe(255);
    expect(Math.min(...dots)).toBeLessThan((0.3 / DEEP) * 255);
  });
});

describe('a river', () => {
  const { map } = LANDS.find(({ name }) => name === 'song-cau') as (typeof LANDS)[number];

  it('runs into the sea without an edge: as deep as the shallows all the way, and surf breaks only at its mouths', () => {
    const { dots, wide, left, top, each } = shoreOf(withIslets(map), real, boundsOf(map));
    const depthAt = ({ x, z }: { x: number; z: number }) =>
      ((dots[Math.round((z - top) * each - 0.5) * wide + Math.round((x - left) * each - 0.5)] ?? 0) / 255) * DEEP;
    const water = map.cells.filter((cell) => cell.river && cell.ground === 'river');
    expect(water.length).toBeGreaterThan(20);
    for (const cell of water) {
      const depth = depthAt(toWorld(cell.q, cell.r));
      const isMouth = DIRECTIONS.some((side) => !map.byKey.has(hexKey({ q: cell.q + side.q, r: cell.r + side.r })));
      // The line of surf is drawn up to one cell off the land (water.ts).
      expect(depth, hexKey(cell)).toBeGreaterThan(isMouth ? 0.5 : 1.1);
      expect(depth, hexKey(cell)).toBeLessThan(2);
    }
  });

  it('has bridges lighter than any road, near and far', () => {
    const tonesOf = (shape: 'near' | 'far') =>
      buildLand(map, withIslets(map), real).flatMap((square) => {
        const tone = square[shape].getAttribute('tone');
        return Array.from({ length: tone.count }, (_, i) => tone.getX(i));
      });
    for (const shape of ['near', 'far'] as const) expect(tonesOf(shape), shape).toContain(columnOf('stone'));
  });
});

describe('the grass', () => {
  const landNamed = (name: string) =>
    withIslets((LANDS.find((one) => one.name === name) as (typeof LANDS)[number]).map);

  it('tells by its shade how high one is on a hill of terraces, and only there', () => {
    const hill = landNamed('doi-bac-thang');
    const shadeOf = shadesOf(hill);
    const columns = new Map<number, Set<number>>();
    for (const cell of hill.cells) {
      const own = columns.get(cell.height) ?? new Set();
      columns.set(cell.height, own.add(packColumn(16, shadeOf(cell))));
    }
    const steps = [...columns].sort(([a], [b]) => a - b).map(([, own]) => [...own]);
    expect(steps.map((own) => own.length)).toEqual(steps.map(() => 1));
    const shades = steps.map(([own]) => own as number);
    expect(shades).toEqual(shades.toSorted((a, b) => a - b));
    expect(new Set(shades).size).toBe(4);
    const flat = landNamed('mong-ngua');
    const mixed = shadesOf(flat);
    const low = flat.cells.filter(({ height }) => height === 0);
    expect(new Set(low.map((cell) => packColumn(16, mixed(cell)))).size).toBe(4);
  });

  it('keeps its shade when its cell is chosen', () => {
    const hill = landNamed('doi-bac-thang');
    const top = hill.cells.find(
      ({ height, ground }) => height === 5 && ground === 'grass',
    ) as (typeof hill.cells)[number];
    const tone = buildBlock(hill, real, top).getAttribute('tone');
    const columns = new Set(Array.from({ length: tone.count }, (_, i) => tone.getX(i)));
    expect(columns).toContain(packColumn(16, shadesOf(hill)(top)));
  });
});

describe('the pieces', () => {
  it('that the land asks for are there, and as stand-ins too', () => {
    const plain = standIns();
    expect(real.real).toBe(true);
    expect(plain.real).toBe(false);
    const names = new Set(
      LANDS.flatMap(({ map }) => map.cells.flatMap((cell) => dress(map, cell).map((it) => it.name))),
    );
    expect(names.size).toBeGreaterThan(20);
    for (const name of [...names, ...PIECES.map((piece) => piece.name)]) {
      for (const pieces of [real, plain]) {
        const { places, tones, corners } = pieces.get(name);
        expect(corners.length, name).toBeGreaterThan(0);
        expect(tones.length / 2, name).toBe(places.length / 3);
        expect(Math.max(...Array.from(corners)), name).toBeLessThan(places.length / 3);
      }
    }
    expect(() => real.get('dragon')).toThrow('dragon');
  });

  it('are turned so that a river that begins on land runs to its open side', () => {
    for (const direction of DIRECTIONS.keys()) {
      const cell = { q: 0, r: 0, ground: 'river', height: 0, river: 1 << direction, bridge: false } as const;
      const { name, turn } = tileOf({ byKey: new Map() }, cell, 0, 0);
      expect(name).toBe('river_A');
      expect(turn % 3, `${direction}`).toBe(direction % 3);
    }
  });

  it('stand in when the file does not come or is broken, and the land is still whole', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const answers = [
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve(new Response('', { status: 404 })),
      () => Promise.resolve(new Response('not a model')),
    ];
    for (const answer of answers) {
      vi.stubGlobal('fetch', answer);
      expect((await loadPieces([])).real).toBe(false);
    }
    const [first] = LANDS;
    if (!first) throw new Error('no land');
    const squares = buildLand(first.map, withIslets(first.map), standIns());
    expect(squares.length).toBeGreaterThan(0);
  });
});

describe('the picture of colours', () => {
  const dotsOf = (palette: ReturnType<typeof createPalette>) => [...(palette.image.image.data as Uint8Array)];

  it('has a colour for every square a piece names, at every hour and season', () => {
    const columns = new Set(
      PIECES.flatMap(({ name }) =>
        // Near and far, and the plain shape until it comes.
        [real.get(name), real.get(name, true), standIns().get(name)].flatMap(({ tones }) =>
          Array.from(tones)
            .filter((_, i) => i % 2 === 0)
            .map((square) => packColumn(square, 0.99)),
        ),
      ),
    );
    const palette = createPalette();
    for (const season of SEASONS) {
      for (const hour of HOURS) {
        palette.paint(hour, hour, 1, season);
        const dots = dotsOf(palette);
        for (const column of columns) {
          const spots = [0, ROWS - 1].map((row) =>
            dots.slice((row * COLUMNS + column) * 4, (row * COLUMNS + column) * 4 + 3),
          );
          // An unpainted column is white from top to bottom.
          expect(spots, `${season} ${hour} ${column}`).not.toEqual([
            [255, 255, 255],
            [255, 255, 255],
          ]);
        }
      }
    }
  });

  it('is another for each hour and season, and between two hours it is between', () => {
    const palette = createPalette();
    const painted = (...how: Parameters<typeof palette.paint>) => {
      palette.paint(...how);
      return dotsOf(palette);
    };
    const all = SEASONS.flatMap((season) => HOURS.map((hour) => painted(hour, hour, 1, season).join()));
    expect(new Set(all).size).toBe(SEASONS.length * HOURS.length);
    // The pack's own grass goes with the hour, not only what is ours.
    const grass = (hour: (typeof HOURS)[number]) =>
      painted(hour, hour, 1, 'green').slice(...[0, 4].map((n) => packColumn(16, 0) * 4 + n));
    const [byDay, byNight] = [grass('day'), grass('night')];
    expect(byNight[1]).toBeLessThan((byDay[1] ?? 0) * 0.7);
    const [day, half, night] = [0, 0.5, 1].map((share) => painted('day', 'night', share, 'green'));
    for (const [i, value] of (half ?? []).entries()) {
      const [a, b] = [day?.[i] ?? 0, night?.[i] ?? 0];
      expect(value).toBeGreaterThanOrEqual(Math.min(a, b) - 1);
      expect(value).toBeLessThanOrEqual(Math.max(a, b) + 1);
    }
  });
});

it('a cell in the picture is the same cell under the finger', () => {
  for (const { map } of LANDS) {
    for (const cell of map.cells) {
      const { x, z } = toWorld(cell.q, cell.r);
      expect(hexKey(toHex(x + 0.4, z - 0.4))).toBe(hexKey(cell));
    }
  }
});
