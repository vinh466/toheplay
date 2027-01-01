import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';
import { FILES } from '../content/files.ts';
import first from '../content/levels/first.json' with { type: 'json' };
import { fromOffset, type Hex, hexKey, sameHex } from '../rules/hex.ts';
import { FORMAT, type Level, RULES, readLevel } from '../rules/level.ts';
import {
  type Cells,
  cellsOf,
  type Drawn,
  drawSketch,
  isCleanCoast,
  isStraight,
  type Spot,
  waterBeside,
} from '../sketch/draw.ts';
import { readSketch, type Sketch } from '../sketch/sketch.ts';
import { beside, directionTo, turnBetween } from '../sketch/way.ts';
import { playBot } from './bot.ts';
import { sketches } from './sketches.ts';

const files = sketches();
const SIDES = [0, 1, 2, 3, 4, 5];

function draw(draft: unknown): Drawn {
  const { drawn, faults } = drawSketch(draft);
  if (!drawn) throw new Error(JSON.stringify(faults));
  return drawn;
}
const cell = (column: number, row: number) => fromOffset(column, row);
const spot = ({ spots }: Drawn, at: Hex) => spots.get(hexKey(at)) as Spot;

/** The cells as a level, with the waves of the first one, dealt to all gates. */
function levelOf(map: Cells): Level {
  const waves = first.play.waves.map((wave) => ({
    ...wave,
    groups: wave.groups.map((group, i) => ({ ...group, gate: i % map.gates.length })),
  }));
  const { land: _land, gates: _gates, heights: _heights, ...rest } = first.play;
  const play = { ...rest, ...map, waves };
  const { level, faults } = readLevel({
    format: FORMAT,
    version: 1,
    rules: RULES,
    id: 'x',
    hash: '0'.repeat(64),
    play,
  });
  if (!level) throw new Error(JSON.stringify(faults));
  return level;
}

/** A cell's height on the side of a neighbour. */
const heightTowards = (from: Spot, to: Spot): number =>
  from.height + (from.slope && from.slope.direction === directionTo(from, to) ? from.slope.rise : 0);

/** Told from the roads alone: the cells that come next to each road cell in a road. */
function nextOnRoads({ roads }: Drawn): ReadonlyMap<string, ReadonlySet<string>> {
  const next = new Map<string, Set<string>>();
  for (const road of roads) {
    road.forEach((at, i) => {
      const mine = next.get(hexKey(at)) ?? new Set<string>();
      for (const other of [road[i - 1], road[i + 1]]) if (other) mine.add(hexKey(other));
      next.set(hexKey(at), mine);
    });
  }
  return next;
}

/** What must be true of every map, whatever its sketch. Gives what is not. */
function broken(sketch: Sketch, drawn: Drawn): string[] {
  const wrong: string[] = [];
  const say = (what: string, at: Hex) => wrong.push(`${what} at ${hexKey(at)}`);
  const next = nextOnRoads(drawn);
  const points = new Set([...sketch.ways.flat(), ...sketch.rivers.flat(), sketch.keep].map(hexKey));
  const kept = new Set(
    [sketch.keep, ...sketch.ways.flat()].flatMap((at) => [at, ...SIDES.map((d) => beside(at, d))]).map(hexKey),
  );
  for (const one of drawn.spots.values()) {
    if (!one.bridge && !kept.has(hexKey(one))) {
      // A bridge is over water, so it may come between two stretches.
      const water = SIDES.reduce((sides, d) => (drawn.spots.has(hexKey(beside(one, d))) ? sides : sides | (1 << d)), 0);
      if (!isCleanCoast(waterBeside(drawn.spots, one)) && !isCleanCoast(water)) say('ragged coast', one);
    }
    const wet = [one, ...SIDES.map((d) => drawn.spots.get(hexKey(beside(one, d))))];
    const low = waterBeside(drawn.spots, one) || wet.some((other) => other?.river);
    if (low && !one.road && one.height > 0) say('high at the water', one);
    if (one.road && one.ground !== 'road') say('something on a road', one);
    if (one.river && one.road && !(isStraight(one.river) && isStraight(one.road) && one.river !== one.road)) {
      say('river not crossed square on', one);
    }
    if (one.bridge && !isStraight(one.road)) say('bent bridge', one);
    if (one.slope && !(isStraight(one.road) && one.slope.rise > 0 && one.slope.rise <= 2)) say('bad slope', one);
    const painted = sketch.cover.get(hexKey(one));
    if (painted && one.ground !== painted && !points.has(hexKey(one))) say('painted over', one);
    // Two road cells side by side follow each other, or both have the same one next to them: a split or a join.
    const mine = next.get(hexKey(one));
    for (const d of mine ? SIDES : []) {
      const [key, theirs] = [hexKey(beside(one, d)), next.get(hexKey(beside(one, d)))];
      if (mine && theirs && !mine.has(key) && ![...theirs].some((other) => mine.has(other))) say('roads touch', one);
    }
  }
  sketch.ways.forEach((points, i) => {
    const road = drawn.roads[i] as readonly Hex[];
    let from = -1;
    for (const point of [...points, sketch.keep]) {
      const at = road.findIndex((other) => sameHex(other, point));
      if (at <= from) say('point not passed in its turn', point);
      from = at;
    }
    if (from !== road.length - 1) say('does not end at the keep', sketch.keep);
    if (new Set(road.map(hexKey)).size < road.length) say('crosses itself', sketch.keep);
    // Up and down: where one cell ends, the next begins.
    road.slice(1).forEach((to, k) => {
      const [here, there] = [spot(drawn, road[k] as Hex), spot(drawn, to)];
      if (heightTowards(here, there) !== heightTowards(there, here)) say('a cliff in the road', to);
    });
    const turns = road.slice(1).map((to, k) => directionTo(road[k] as Hex, to));
    turns.slice(1).forEach((turn, k) => {
      if (turnBetween(turn, turns[k] as number) > 1) say('sharp turn', road[k + 1] as Hex);
    });
  });
  return wrong;
}

/** A plain land of 11 by 9 with a road down its middle, changed as told. */
const plain = (change: Readonly<Record<string, unknown>> = {}) => ({
  seed: 5,
  land: Array.from({ length: 9 }, () => '0'.repeat(11)),
  keep: [5, 8],
  ways: [[[5, 0]]],
  woods: 0,
  clear: 2,
  bends: 0,
  bridges: false,
  ...change,
});

describe('every sketch there is', () => {
  it('counts the levels and the lands of the trial, and each once', () => {
    const names = files.map(({ name }) => name.replace('.json', ''));
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(FILES.map(({ id }) => id)));
    expect(names.length, 'lands that are no level yet').toBeGreaterThan(FILES.length);
  });

  it.each(files)('$name gives the cells in its file, and they are as they must be', ({ draft, map }) => {
    const read = readSketch(draft);
    if ('faults' in read) throw new Error(JSON.stringify(read.faults));
    const drawn = draw(draft);
    expect(cellsOf(drawn), 'draw it again: pnpm run draw').toEqual(map);
    expect(broken(read.sketch, drawn)).toEqual([]);
  });

  it.each(files)('$name reads from its file as the tool drew it, cell for cell', ({ draft, map }) => {
    const { spots } = draw(draft);
    const { cells } = levelOf(map).map;
    expect(cells).toHaveLength(spots.size);
    for (const { q, r, ground, height, river, bridge, slope } of cells) {
      const one = spots.get(hexKey({ q, r })) as Spot;
      expect({ ground, height, river, bridge, slope }, hexKey(one)).toEqual({
        ground: one.ground,
        height: one.height,
        river: one.river,
        bridge: one.bridge,
        slope: one.slope,
      });
    }
  });

  it.each(files)('$name can be played to its end', ({ map }) => {
    const { state } = playBot(levelOf(map), ['arrow', 'cannon', 'frost'], 6);
    expect(['won', 'lost']).toContain(state.phase);
  });
});

describe('the coast', () => {
  it('loses its specks and one-cell necks, and holes of one cell are filled', () => {
    const land = [
      '           ',
      ' 000000000 ',
      ' 000000000 ',
      ' 0000 0000 ',
      ' 0000000000',
      ' 000000000 ',
      ' 000000000 ',
      '           ',
      '         0 ',
    ];
    const drawn = draw(plain({ land, keep: [3, 5], ways: [[[7, 2]]] }));
    expect(drawn.spots.has(hexKey(cell(5, 3))), 'the hole').toBe(true);
    expect(drawn.spots.has(hexKey(cell(9, 8))), 'the speck').toBe(false);
    expect(isCleanCoast(0b001001)).toBe(false);
    expect(isCleanCoast(0b011110)).toBe(true);
    expect(isCleanCoast(0b100011), 'across the first side').toBe(true);
    expect(isCleanCoast(0b011111)).toBe(false);
  });

  it('stays where a road needs it', () => {
    const land = [
      '000   0    ',
      '00000000000',
      '00000000000',
      '00000000000',
      '00000000000',
      '00000000000',
      '00000000000',
    ];
    const drawn = draw(plain({ land, keep: [5, 5], ways: [[[6, 0]]] }));
    expect(spot(drawn, cell(6, 0)).ground).toBe('road');
  });
});

describe('rivers', () => {
  const river = [
    [0, 4],
    [10, 4],
  ];

  it('are crossed square on, and are written down as they flow', () => {
    const drawn = draw(plain({ rivers: [river] }));
    const wet = [...drawn.spots.values()].filter((one) => one.river);
    expect(wet.length).toBeGreaterThanOrEqual(11);
    expect(wet.filter((one) => one.road)).toHaveLength(1);
    expect(drawn.land.join('').replaceAll(/[^~]/g, '')).toHaveLength(wet.length - 1);
    expect(drawn.rivers).toEqual([{ at: river[0], way: expect.stringMatching(/^[0-5]{10,}$/) }]);
  });

  it('are not crossed in a bend: the road goes round to a straight stretch', () => {
    // Every cell is a bend up to column 6.
    const bends = [
      ...[
        [0, 4],
        [1, 4],
        [1, 5],
        [2, 5],
        [3, 4],
        [4, 4],
        [4, 5],
        [5, 5],
        [6, 4],
        [7, 4],
      ],
      ...[
        [8, 4],
        [9, 4],
        [10, 4],
      ],
    ];
    const drawn = draw(plain({ rivers: [bends], ways: [[[2, 0]]], keep: [2, 8] }));
    const over = [...drawn.spots.values()].filter((one) => one.river && one.road);
    expect(over.map((one) => isStraight(one.river) && isStraight(one.road) && one.river !== one.road)).toEqual([true]);
    expect(over[0]?.q).toBeGreaterThanOrEqual(cell(7, 4).q);
  });

  it('end in the river they meet', () => {
    const side = [
      [5, 0],
      [5, 8],
    ];
    const drawn = draw(plain({ rivers: [river, side], keep: [9, 8], ways: [[[8, 0]]] }));
    const wetIn = (row: number) => [...drawn.spots.values()].filter((one) => one.r === row && one.river).length;
    expect(wetIn(1)).toBeGreaterThan(0);
    expect(wetIn(7)).toBe(0);
    expect(
      [...drawn.spots.values()].filter((one) => SIDES.filter((d) => (one.river >> d) & 1).length === 3),
    ).toHaveLength(1);
  });
});

describe('roads', () => {
  it('cross the sea only where bridges are allowed, in one line', () => {
    const land = [
      '00000000000',
      '00000000000',
      '00000000000',
      '',
      '',
      '00000000000',
      '00000000000',
      '00000000000',
      '00000000000',
    ];
    expect(drawSketch(plain({ land })).faults).toEqual([{ code: 'road-blocked', at: cell(5, 8), from: cell(5, 0) }]);
    const drawn = draw(plain({ land, bridges: true }));
    expect([...drawn.spots.values()].filter((one) => one.bridge)).toHaveLength(2);
  });

  it('go with an older one from the same gate until its last point in common, and join where told', () => {
    const both = [
      [5, 0],
      [5, 2],
    ];
    const ways = [
      [...both, [2, 4], [5, 7]],
      [...both, [8, 4], [5, 7]],
    ];
    const land = Array.from({ length: 11 }, () => '0'.repeat(11));
    const drawn = draw(plain({ land, ways, keep: [5, 10] }));
    const [one, two] = drawn.roads as [readonly Hex[], readonly Hex[]];
    const shared = one.filter((at) => two.some((other) => sameHex(at, other)));
    expect(shared.map(hexKey)).toEqual([...one.slice(0, 3), ...one.slice(-4)].map(hexKey));
    expect(drawn.gates).toHaveLength(1);
    expect(drawn.gates[0]?.ways).toHaveLength(2);
  });

  it('climb only where they run straight, two at a time, and hide behind no cliff', () => {
    const land = Array.from({ length: 13 }, (_, row) => (row > 5 ? '5' : '0').repeat(11));
    const drawn = draw(plain({ land, keep: [5, 9], ways: [[[5, 1]]] }));
    const road = drawn.roads[0]?.map((at) => spot(drawn, at)) as Spot[];
    const slopes = road.filter((one) => one.slope);
    expect(slopes.map((one) => one.slope?.rise).reduce((sum: number, rise) => sum + (rise ?? 0), 0)).toBe(5);
    for (const one of road) {
      for (const d of SIDES) {
        const next = drawn.spots.get(hexKey(beside(one, d)));
        if (next && !next.road) expect(Math.abs(next.height - one.height)).toBeLessThanOrEqual(2);
      }
    }
    const read = readSketch(plain({ land, keep: [5, 9], ways: [[[5, 1]]] }));
    if ('faults' in read) throw new Error('faults');
    expect(broken(read.sketch, drawn)).toEqual([]);
  });

  it('meet at one height where they split, though the land on the two sides is not the same', () => {
    const land = Array.from({ length: 21 }, (_, row) =>
      Array.from({ length: 17 }, (_, column) => (row > 2 && row < 17 && column < 8 ? 4 : 0)).join(''),
    );
    const ways = [
      [
        [8, 0],
        [8, 3],
        [3, 9],
        [8, 16],
      ],
      [
        [8, 0],
        [8, 3],
        [13, 9],
        [8, 16],
      ],
    ];
    const draft = plain({ land, ways, keep: [8, 20] });
    const read = readSketch(draft);
    if ('faults' in read) throw new Error('faults');
    const drawn = draw(draft);
    expect(broken(read.sketch, drawn)).toEqual([]);
    expect(drawn.roads.map((road) => Math.max(...road.map((at) => spot(drawn, at).height)))[0]).toBeGreaterThan(1);
  });

  it('go their own ways when one of a gate has more points than the other, whichever comes first', () => {
    const long = [
      [5, 0],
      [1, 4],
    ];
    for (const ways of [
      [long, [[5, 0]]],
      [[[5, 0]], long],
    ]) {
      const drawn = draw(plain({ ways }));
      expect(drawn.gates[0]?.ways.map((way) => way.length).sort((a, b) => a - b)[0]).toBeLessThan(12);
      expect(new Set(drawn.gates[0]?.ways).size).toBe(2);
    }
  });

  it('join at once when a gate lies on an older road', () => {
    const through = [
      [5, 0],
      [5, 4],
    ];
    const drawn = draw(plain({ ways: [through, [[5, 4]]] }));
    expect(drawn.gates).toHaveLength(2);
    expect(drawn.roads[1]?.map(hexKey)).toEqual(drawn.roads[0]?.slice(-5).map(hexKey));
  });

  it('go round what is painted, but for a point set there', () => {
    const cover = ['', '', '', '    ooo', '    ooo'];
    const drawn = draw(plain({ cover }));
    const on = (column: number, row: number) => spot(drawn, cell(column, row)).ground;
    expect([on(4, 3), on(5, 3), on(6, 3), on(4, 4), on(5, 4), on(6, 4)]).toEqual(Array(6).fill('rock'));
    const through = draw(
      plain({
        cover: ['', '', '', '    o'],
        ways: [
          [
            [5, 0],
            [4, 3],
          ],
        ],
      }),
    );
    expect(spot(through, cell(4, 3)).ground).toBe('road');
  });
});

describe('woods', () => {
  it('keep clear of the roads, and what is painted stays', () => {
    const cover = Array.from({ length: 9 }, (_, row) => (row === 3 ? 'o..t.  oo..' : ''));
    const read = readSketch(plain({ woods: 100, clear: 3, cover }));
    const drawn = draw(plain({ woods: 100, clear: 3, cover }));
    if ('faults' in read) throw new Error('faults');
    expect(broken(read.sketch, drawn)).toEqual([]);
    const trees = [...drawn.spots.values()].filter(
      (one) => one.ground === 'tree' && !read.sketch.cover.has(hexKey(one)),
    );
    expect(trees.filter((one) => one.near >= 3).length).toBeGreaterThan(12);
    expect(trees.filter((one) => one.near < 3).length).toBeLessThan(5);
  });
});

describe('a sketch with one fault', () => {
  const faults = (change: Readonly<Record<string, unknown>>) => drawSketch(plain(change)).faults;
  const field = (path: string) => [{ code: 'field', path }];

  it('has a value that is missing, of another kind, out of its range or unknown', () => {
    expect(drawSketch(plain()).faults).toBeUndefined();
    for (const raw of [null, 7, 'x', []]) expect(drawSketch(raw).faults).toContainEqual({ code: 'field', path: '' });
    for (const [change, path] of [
      [{ extra: 1 }, 'extra'],
      [{ seed: 0.5 }, 'seed'],
      [{ woods: 101 }, 'woods'],
      [{ clear: 0 }, 'clear'],
      [{ bends: '3' }, 'bends'],
      [{ bridges: 1 }, 'bridges'],
      [{ keep: [5, 9] }, 'keep'],
      [{ ways: [] }, 'ways'],
      [{ ways: [[]] }, 'ways.0'],
      [
        {
          ways: [
            [
              [5, 0],
              [11, 3],
            ],
          ],
        },
        'ways.0.1',
      ],
      [{ rivers: [[[0, 3]]] }, 'rivers.0'],
      [
        {
          ways: [
            [
              [5, 0],
              [5, 3],
              [5, 3],
            ],
          ],
        },
        'ways.0.2',
      ],
      [
        {
          ways: [
            [
              [5, 0],
              [5, 8],
            ],
          ],
        },
        'ways.0.1',
      ],
      [
        {
          ways: Array.from({ length: 5 }, (_, i) => [
            [5, 0],
            [i, 4],
          ]),
        },
        'ways.4',
      ],
      [
        {
          rivers: [
            [
              [0, 3],
              [5, 3],
              [0, 3],
            ],
          ],
        },
        'rivers.0.2',
      ],
      [{ cover: ['x'] }, 'cover.0'],
      [{ wish: 0 }, 'wish'],
    ] as const) {
      expect(faults(change), path).toEqual(field(path));
    }
    const land = plain().land;
    expect(faults({ land: [...land, 'a'] })).toEqual(field('land.9'));
    expect(faults({ land: Array.from({ length: 12 }, () => '0'.repeat(100)) }), 'too much land').toEqual(field('land'));
    expect(faults({ land: ['', ''], keep: [0, 0], ways: [[[0, 1]]] })).toEqual(field('land'));
  });

  it('has a point where none can be', () => {
    const land = plain().land.map((line, row) => (row < 2 ? `${line.slice(0, 7)}    ` : line));
    expect(faults({ land, ways: [[[9, 0]]] })).toEqual([{ code: 'point-at-sea', at: cell(9, 0) }]);
    const river = [
      [0, 4],
      [10, 4],
    ];
    expect(faults({ rivers: [river], keep: [0, 4] })).toEqual([{ code: 'point-in-river', at: cell(0, 4) }]);
  });

  it('has a point that cannot be reached', () => {
    const land = plain().land.map((line, row) => (row === 4 ? '' : line));
    expect(faults({ land })).toEqual([{ code: 'road-blocked', at: cell(5, 8), from: cell(5, 0) }]);
    const river = [
      [0, 2],
      [5, 2],
      [5, 6],
      [0, 6],
    ];
    expect(faults({ land, rivers: [river], ways: [[[5, 7]]] })).toEqual([
      { code: 'river-blocked', at: cell(5, 6), from: cell(5, 2) },
    ]);
  });

  it('has a road that joins another too soon, or runs beside it', () => {
    const first = [
      [5, 0],
      [5, 4],
    ];
    const missed = [
      [1, 0],
      [5, 4],
      [9, 5],
    ];
    expect(faults({ ways: [first, missed] })).toEqual([{ code: 'point-missed', at: cell(9, 5) }]);
    const first3 = [...first, [5, 6]];
    const back = [
      [1, 0],
      [5, 6],
      [5, 4],
    ];
    expect(faults({ ways: [first3, back] })).toEqual([{ code: 'point-missed', at: cell(5, 4) }]);
    expect(faults({ ways: [first, first] })).toEqual([{ code: 'way-twice', at: cell(5, 0) }]);
    const close = faults({ ways: [[[5, 0]], [[6, 0]]] });
    expect(close?.map((fault) => fault.code)).toContain('roads-touch');
  });
});

describe('a sketch whose roads do not go together', () => {
  const wideDraft = (change: Readonly<Record<string, unknown>>) =>
    plain({ land: Array.from({ length: 17 }, () => '0'.repeat(17)), keep: [8, 16], ...change });
  const wide = (change: Readonly<Record<string, unknown>>) => drawSketch(wideDraft(change)).faults;

  it('passes its points after a join in another order', () => {
    const ways = [
      [
        [8, 0],
        [8, 3],
        [8, 7],
        [8, 11],
      ],
      [
        [1, 0],
        [8, 3],
        [8, 11],
        [8, 7],
      ],
    ];
    expect(wide({ ways })).toEqual([{ code: 'point-missed', at: cell(8, 7) }]);
  });

  it('has a gate on an older road, and yet goes a way of its own', () => {
    const ways = [
      [
        [8, 0],
        [8, 4],
        [8, 12],
      ],
      [
        [8, 12],
        [13, 8],
        [8, 4],
      ],
    ];
    expect(wide({ ways })).toEqual([{ code: 'point-missed', at: cell(13, 8) }]);
  });

  it('goes back to a road that brings it where it was', () => {
    const ways = [
      [
        [8, 0],
        [8, 8],
      ],
      [
        [2, 1],
        [3, 5],
        [8, 8],
      ],
      [
        [8, 0],
        [8, 8],
        [3, 5],
      ],
    ];
    expect(wide({ ways })).toEqual([{ code: 'road-loops', at: cell(8, 8) }]);
  });

  it('has a gate in the sea, on what was to be the bridge of another', () => {
    const land = Array.from({ length: 17 }, (_, row) => (row > 5 && row < 11 ? '' : '0'.repeat(17)));
    const ways = [
      [[8, 0]],
      [
        [8, 9],
        [2, 14],
      ],
    ];
    expect(wide({ land, bridges: true, ways })).toEqual([{ code: 'point-at-sea', at: cell(8, 9) }]);
    expect(wide({ land, bridges: true, ways: ways.toReversed() })).toEqual([{ code: 'point-at-sea', at: cell(8, 9) }]);
  });

  it('has two roads that join in a river', () => {
    const rivers = [
      [
        [0, 8],
        [16, 8],
      ],
    ];
    const crossing = draw(wideDraft({ rivers, ways: [[[8, 2]]] }));
    const over = [...crossing.spots.values()].find((one) => one.river && one.road) as Spot;
    const at = [over.q + (over.r - (over.r & 1)) / 2, over.r];
    expect(
      wide({
        rivers,
        ways: [
          [[8, 2], at],
          [[2, 1], at],
        ],
      }),
    ).toEqual([{ code: 'point-in-river', at: { q: over.q, r: over.r } }]);
  });

  it('has two roads that split in a river', () => {
    const rivers = [
      [
        [0, 8],
        [16, 8],
      ],
    ];
    const crossing = draw(wideDraft({ rivers, ways: [[[8, 2]]] }));
    const over = [...crossing.spots.values()].find((one) => one.river && one.road) as Spot;
    const at = [over.q + (over.r - (over.r & 1)) / 2, over.r];
    const ways = [
      [[8, 2], at],
      [[8, 2], at, [2, 13]],
    ];
    expect(wide({ rivers, ways })).toEqual([{ code: 'point-in-river', at: { q: over.q, r: over.r } }]);
  });

  it('has a split and a join too near each other for the height between them', () => {
    const land = Array.from({ length: 17 }, (_, row) => (row < 9 ? '9' : '0').repeat(17));
    // The first goes round and has room to climb; the second has three cells.
    const ways = [
      [
        [8, 1],
        [8, 5],
        [1, 5],
        [1, 10],
        [8, 9],
      ],
      [
        [8, 1],
        [8, 5],
        [8, 9],
      ],
    ];
    expect(wide({ land, ways, bends: 0 })).toEqual([{ code: 'road-too-steep', at: cell(8, 5) }]);
  });
});

describe('any sketch', () => {
  /** Whole numbers below `most`, always the same ones. */
  function dice(seed: number) {
    let at = seed;
    return (most: number) => {
      at = (Math.imul(at, 1103515245) + 12345) >>> 0;
      return Math.floor((at / 2 ** 32) * most);
    };
  }

  it('gives a map as it must be, or says what is wrong', () => {
    let drawings = 0;
    let meetings = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const roll = dice(seed);
      const [columns, rows] = [15 + roll(8), 14 + roll(8)];
      const land = Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, () => (roll(60) === 0 ? ' ' : String(row < 7 ? roll(2) : 2 + roll(2)))).join(
          '',
        ),
      );
      // Three apart and none twice, so that most sketches can be drawn.
      const free = Array.from({ length: Math.floor(rows / 3) * Math.floor(columns / 3) }, (_, i) => [
        1 + 3 * (i % Math.floor(columns / 3)),
        1 + 3 * Math.floor(i / Math.floor(columns / 3)),
      ]);
      const point = () => free.splice(roll(free.length), 1)[0] as number[];
      // A way often begins as one before it, or ends as one, so that roads share, split and join.
      const ways: number[][][] = [];
      for (let left = 2 + roll(2); left > 0; left--) {
        const older = ways[roll(ways.length || 1)] ?? [];
        const head = roll(2) === 0 ? older.slice(0, 1) : [];
        const tail = older.length > 1 && roll(2) === 0 ? older.slice(-1) : [];
        ways.push([...head, ...Array.from({ length: 1 + roll(2) }, point), ...tail]);
      }
      const rivers =
        roll(3) === 0
          ? {
              rivers: [
                [
                  [0, roll(rows)],
                  [columns - 1, roll(rows)],
                ],
              ],
            }
          : {};
      const dials = { seed, woods: roll(101), clear: 1 + roll(3), bends: roll(101), bridges: roll(2) === 0 };
      const draft = { land, keep: point(), ways, ...rivers, ...dials };
      const read = readSketch(draft);
      const { drawn, faults } = drawSketch(draft);
      if (faults) expect(faults.length).toBeGreaterThan(0);
      if (!drawn || 'faults' in read) continue;
      drawings += 1;
      if ([...drawn.spots.values()].some((one) => SIDES.filter((d) => (one.road >> d) & 1).length > 2)) meetings += 1;
      expect(broken(read.sketch, drawn), `seed ${seed}`).toEqual([]);
    }
    expect(drawings).toBeGreaterThan(40);
    expect(meetings, 'where roads meet').toBeGreaterThan(12);
    // A machine under load takes its time.
  }, 30_000);

  it('however broken, never makes the tool throw', () => {
    // Nothing at all in a list: no file has it, a program may.
    expect(drawSketch(plain({ ways: new Array(1) })).faults).toEqual([{ code: 'field', path: 'ways.0' }]);
    const junk = [null, 0, -1, 1e99, '', 'x', [], {}, [[]], [null], true, [0, 0], '9'.repeat(500)];
    const good = files.find(({ name }) => name === 'song-cau.json')?.draft as Record<string, unknown>;
    const small = {
      ...good,
      land: plain().land,
      keep: [5, 8],
      ways: [
        [
          [5, 0],
          [4, 3],
        ],
      ],
      rivers: [
        [
          [0, 5],
          [10, 5],
        ],
      ],
      cover: ['.t'],
    };
    const paths: string[][] = [];
    const walk = (value: unknown, path: string[]) => {
      if (path.length > 0) paths.push(path);
      if (typeof value === 'object' && value !== null)
        for (const [name, inner] of Object.entries(value)) walk(inner, [...path, name]);
    };
    walk(small, []);
    for (const path of paths) {
      for (const value of junk) {
        const spoiled = structuredClone(small) as Record<string, unknown>;
        const holder = path.slice(0, -1).reduce((at, name) => at[name] as Record<string, unknown>, spoiled);
        holder[path.at(-1) as string] = value;
        const { drawn, faults } = drawSketch(spoiled);
        expect(drawn === undefined).toBe(faults !== undefined);
      }
    }
  });
});

it('neither the sketch tool, the machines nor the Studio are in what a phone loads', async () => {
  const { output } = (await build({
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    logLevel: 'error',
    build: { write: false, minify: false },
  })) as Rolldown.RolldownOutput;
  const chunks = output.filter((file) => file.type === 'chunk');
  const modules = chunks.flatMap(({ moduleIds }) => moduleIds);
  expect(modules.filter((id) => id.endsWith('/client/game.ts'))).toHaveLength(1);
  expect(modules.filter((id) => /\/hex-defense\/(?:sketch|bots|studio|tools|test)\//.test(id))).toEqual([]);
  // The draft in a level's file stays out as well.
  const code = chunks.map((chunk) => chunk.code).join('');
  expect(code).toContain(first.hash);
  // `bends` as a name only: the words of a level may speak of bends.
  for (const name of [/\bbends["']?:/, /woods/, /roads-touch/]) expect(code).not.toMatch(name);
}, 30_000);
