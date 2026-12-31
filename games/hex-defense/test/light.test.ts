// Light, which counts by night: which cells are lit, and what a hit does in the dark.
import { describe, expect, it } from 'vitest';
import { FIRST_LEVEL } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, LIGHT, type ShooterKind, STEPS_PER_SECOND, TOWERS } from '../content/units.ts';
import { command, type GameEvent, newGame, type State, step } from '../rules/game.ts';
import { type Hex, hexKey, lengthSquared, UNIT } from '../rules/hex.ts';
import type { Hour, Level } from '../rules/level.ts';
import { cellOn, cellsAround, hourOf, inTheDark, isNight, litBy } from '../rules/light.ts';
import type { Road } from '../rules/map.ts';
import { createTrials } from '../rules/trial.ts';
import { LINE_IDS, roadSeen } from '../rules/worth.ts';
import { spots } from './bot.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

/** The first land with another light, and all that can be built. */
const at = (hour: Hour): Level => ({
  ...FIRST_LEVEL,
  towers: [...FIRST_LEVEL.towers, 'lamp'],
  look: { ...FIRST_LEVEL.look, hours: [{ from: 0, hour }] },
});
const NIGHT = at('night');
const DAY = at('day');
const { map } = NIGHT;
const ROAD = map.roads[0] as Road;
const [spot] = spots(map) as [Hex];

/** A wave under way with these on the road, and nobody else to come. */
function playing(level: Level, foes: readonly { kind: EnemyKind; distance: number; slow?: number }[]): State {
  const state = newGame(level);
  Object.assign(state, { gold: [10_000], phase: 'wave', wave: 1, waveStep: -100_000 });
  state.foes = foes.map((foe, i) => ({
    ...{ id: i + 1, road: 0, maxHealth: 1000, health: 1000, moved: 0, slow: 0 },
    ...foe,
    distance: Math.round(foe.distance),
  }));
  return state;
}
const build = (level: Level, state: State, kind: ShooterKind | 'lamp', { q, r }: Hex, raised = 0) => {
  expect(command(level, state, { type: 'build', player: 0, kind, q, r })).toBe(true);
  for (let i = 0; i < raised; i++)
    expect(command(level, state, { type: 'upgrade', player: 0, q, r }), `${kind} ${i + 1}`).toBe(true);
};
type Blow = Extract<GameEvent, { type: 'hit' }>;
/** The first blows that fall in one step. */
function blows(level: Level, state: State): Blow[] {
  for (let i = 0; i < 400; i++) {
    const hits = step(level, state).filter((event) => event.type === 'hit');
    if (hits.length > 0) return hits;
  }
  throw new Error('nobody was struck');
}
/** What the tower's first blow takes from one who stands before it. */
const blowOf = (level: Level, kind: ShooterKind, raised: number, enemy: EnemyKind, slow = 0): Blow => {
  const state = playing(level, [{ kind: enemy, distance: 5 * UNIT, slow }]);
  build(level, state, kind, spot, raised);
  return blows(level, state)[0] as Blow;
};

describe('which cells are lit', () => {
  it('are those whose middle is within the light of a lamp or of the keep, on every land', () => {
    for (const { name, map: drawn } of sketches()) {
      const { map: land } = levelOn(drawn);
      const free = spots(land);
      for (const count of [0, 1, 12]) {
        const towers = free
          .filter((_, i) => i % 7 === 0)
          .slice(0, count)
          .map(({ q, r }, i) => ({ q, r, kind: 'lamp' as const, level: i % 3 }));
        const lit = litBy(land, towers);
        const lights = [
          { ...land.keep, light: LIGHT.keep },
          ...towers.map(({ q, r, level }) => ({ q, r, light: TOWERS.lamp[level]?.light ?? 0 })),
        ];
        for (const cell of land.cells) {
          const expected = lights.some(
            ({ q, r, light }) => lengthSquared(cell.q - q, cell.r - r) * UNIT * UNIT <= light * light,
          );
          expect(lit.has(hexKey(cell)), `${name}, ${count} lamps, ${hexKey(cell)}`).toBe(expected);
        }
      }
    }
  });

  it('are 19, 31 and 37 for the three lamps, and one for a tower that shoots', () => {
    const lit = (kind: ShooterKind | 'lamp', level: number) =>
      litBy({ keep: { q: 99, r: 99 } }, [{ ...spot, kind, level }]).size -
      cellsAround({ q: 99, r: 99 }, LIGHT.keep).length;
    expect([0, 1, 2].map((level) => lit('lamp', level))).toEqual([19, 31, 37]);
    expect(lit('arrow', 2)).toBe(1);
  });

  it('change when a lamp is built, raised or sold, and are not reckoned again before', () => {
    const state = newGame(NIGHT);
    state.gold = [1000];
    const lit = () => litBy(map, state.towers);
    const sizes = [lit().size];
    build(NIGHT, state, 'lamp', spot);
    sizes.push(lit().size);
    expect(lit()).toBe(lit());
    const before = lit();
    for (let i = 0; i < 50; i++) step(NIGHT, state);
    expect(lit(), 'the same after some steps').toBe(before);
    command(NIGHT, state, { type: 'upgrade', player: 0, ...spot });
    sizes.push(lit().size);
    expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
    expect(new Set(sizes).size).toBe(3);
    command(NIGHT, state, { type: 'sell', player: 0, ...spot });
    expect(lit().size).toBe(sizes[0]);
  });

  it('change half way between two cells for who walks', () => {
    const [first, second] = ROAD.cells as [Hex, Hex];
    expect(cellOn(ROAD, 0)).toBe(first);
    expect(cellOn(ROAD, UNIT / 2 - 1)).toBe(first);
    expect(cellOn(ROAD, UNIT / 2)).toBe(second);
    expect(cellOn(ROAD, UNIT)).toBe(second);
    expect(cellOn(ROAD, ROAD.length)).toEqual(map.keep);
  });

  it('count only by night', () => {
    const look = {
      season: 'green',
      hours: [
        { from: 0, hour: 'day' },
        { from: 2, hour: 'dusk' },
        { from: 3, hour: 'night' },
      ],
    } as const;
    expect([0, 1, 2, 3, 9].map((wave) => hourOf(look, wave))).toEqual(['day', 'day', 'dusk', 'night', 'night']);
    expect([0, 1, 2, 3, 9].map((wave) => isNight(look, wave))).toEqual([false, false, false, true, true]);
  });
});

describe('a hit in the dark', () => {
  it('takes seven parts of ten, to the nearest', () => {
    for (const kind of ['arrow', 'cannon', 'frost'] as const)
      for (const [level, { damage }] of TOWERS[kind].entries()) {
        const [day, dusk, night] = (['day', 'dusk', 'night'] as const).map((hour) =>
          blowOf(at(hour), kind, level, 'walker'),
        );
        expect(day?.took, 'by day').toBe(damage);
        expect(day?.isDark).toBe(false);
        expect(dusk, 'at dusk all is lit').toEqual(day);
        expect(night?.took).toBe(Math.round((damage * LIGHT.dark) / 100));
        expect(night?.isDark).toBe(true);
      }
    expect([8, 14, 22, 39, 66, 4].map(inTheDark)).toEqual([6, 10, 15, 27, 46, 3]);
  });

  it('counts first the ice, then the light, then armour, and is never nothing', () => {
    const { damage, onIce } = TOWERS.cannon[0] as { damage: number; onIce: number };
    const { armour } = ENEMIES.shell;
    const iced = blowOf(NIGHT, 'cannon', 0, 'shell', 1000);
    expect(iced.took).toBe(inTheDark(Math.floor((damage * onIce) / 100)) - armour);
    // What ice added is held against the same hit in the same dark.
    expect(iced.added).toBe(iced.took - Math.max(1, inTheDark(damage) - armour));
    expect(iced.brokeIce).toBe(true);
    expect(blowOf(NIGHT, 'arrow', 0, 'shell').took).toBe(1);
    // It is the dark and not armour that took it.
    expect(blowOf(NIGHT, 'arrow', 0, 'walker').isBlunted).toBe(false);
  });

  it('is a full one within the light of a lamp or of the keep', () => {
    const { damage } = TOWERS.arrow[0] as { damage: number };
    const state = playing(NIGHT, [{ kind: 'walker', distance: 5 * UNIT }]);
    build(NIGHT, state, 'arrow', spot);
    const beside = spots(map).find(
      (cell) =>
        hexKey(cell) !== hexKey(spot) &&
        litBy(map, [{ ...cell, kind: 'lamp', level: 0 }]).has(hexKey(ROAD.cells[5] as Hex)),
    );
    build(NIGHT, state, 'lamp', beside as Hex);
    expect(blows(NIGHT, state)[0]).toMatchObject({ took: damage, isDark: false });
    expect(state.towers[1]?.cooldown, 'a lamp never shoots').toBe(0);

    const home = playing(NIGHT, [{ kind: 'walker', distance: ROAD.length - 1.4 * UNIT }]);
    const near = spots(map).toSorted((a, b) => away(a) - away(b))[0] as Hex;
    build(NIGHT, home, 'arrow', near);
    expect(blows(NIGHT, home)[0]).toMatchObject({ took: damage, isDark: false });
  });
  const away = ({ q, r }: Hex) => lengthSquared(q - map.keep.q, r - map.keep.r);

  it('asks for each enemy where that one stands', () => {
    // Two side by side, one on the last lit cell before the keep and one behind it in the dark.
    const { flight, damage } = TOWERS.cannon[0] as { flight: number; damage: number };
    const lit = litBy(map, []);
    const edge = ROAD.cells.findIndex((cell) => lit.has(hexKey(cell)));
    const state = playing(NIGHT, [
      { kind: 'walker', distance: (edge - 0.5) * UNIT + 10 },
      { kind: 'walker', distance: (edge - 0.5) * UNIT - (flight + 4) * ENEMIES.walker.speed },
    ]);
    const near = spots(map).toSorted(
      (a, b) => gap(a, ROAD.cells[edge] as Hex) - gap(b, ROAD.cells[edge] as Hex),
    )[0] as Hex;
    build(NIGHT, state, 'cannon', near);
    const found = blows(NIGHT, state);
    expect(found.map(({ id, isDark, took }) => ({ id, isDark, took }))).toEqual([
      { id: 1, isDark: false, took: damage },
      { id: 2, isDark: true, took: inTheDark(damage) },
    ]);
  });
  const gap = (a: Hex, b: Hex) => lengthSquared(a.q - b.q, a.r - b.r);

  it('asks where the enemy stands when it is struck, not when the shot was fired', () => {
    // It leaves the light of a lamp while the arrow flies.
    const [level, state] = [NIGHT, playing(NIGHT, [])];
    const lamp = spots(map).at(20) as Hex;
    build(level, state, 'lamp', lamp);
    const lit = litBy(map, state.towers);
    const last = ROAD.cells.findIndex(
      (cell, i) => lit.has(hexKey(cell)) && !lit.has(hexKey(ROAD.cells[i + 1] ?? cell)),
    );
    expect(last).toBeGreaterThan(0);
    const { flight, damage } = TOWERS.arrow[0] as { flight: number; damage: number };
    const border = (last + 0.5) * UNIT;
    const near = spots(map).find(
      (cell) => hexKey(cell) !== hexKey(lamp) && gap(cell, ROAD.cells[last] as Hex) <= 1,
    ) as Hex;
    build(level, state, 'arrow', near);
    const { speed } = ENEMIES.walker;
    const walkFrom = (distance: number) => {
      const now: State = structuredClone(state);
      now.foes = [{ id: 1, kind: 'walker', road: 0, maxHealth: 1000, health: 1000, distance, moved: 0, slow: 0 }];
      const from = step(level, now).find((event) => event.type === 'shot');
      expect(from, 'fired at once').toBeDefined();
      const fired = lit.has(hexKey(cellOn(ROAD, now.foes[0]?.distance ?? 0)));
      return { fired, ...(blows(level, now)[0] as Blow) };
    };
    expect(walkFrom(border - speed * (flight + 2))).toMatchObject({ fired: true, isDark: false, took: damage });
    expect(walkFrom(border - speed * 2)).toMatchObject({ fired: true, isDark: true, took: inTheDark(damage) });
  });

  it('begins with the wave that brings the night', () => {
    const level: Level = {
      ...DAY,
      look: {
        ...DAY.look,
        hours: [
          { from: 0, hour: 'day' },
          { from: 2, hour: 'night' },
        ],
      },
    };
    const state = newGame(level);
    Object.assign(state, { gold: [10_000], lives: 1000 });
    build(level, state, 'arrow', spot);
    for (const isDark of [false, true]) {
      command(level, state, { type: 'wave', player: 0 });
      expect(blows(level, state)[0]?.isDark, `wave ${state.wave}`).toBe(isDark);
      while (state.phase === 'wave') step(level, state);
    }
  });

  it('costs little: a step by night among many takes less than half as long again as by day', () => {
    const many = (level: Level): State => {
      const state = playing(level, []);
      state.foes = Array.from({ length: 300 }, (_, i) => ({
        ...({ id: i + 1, kind: 'brute', road: 0, maxHealth: 1e6, health: 1e6, moved: 0, slow: 0 } as const),
        distance: Math.floor((ROAD.length * i) / 600),
      }));
      for (const [i, cell] of spots(map).slice(0, 60).entries())
        build(level, state, (['arrow', 'cannon', 'frost', 'lamp'] as const)[i % 4] ?? 'arrow', cell);
      return state;
    };
    const time = (level: Level) => {
      const state = many(level);
      const from = performance.now();
      for (let i = 0; i < 5 * STEPS_PER_SECOND; i++) step(level, state);
      return performance.now() - from;
    };
    for (let i = 0; i < 3; i++) for (const level of [DAY, NIGHT]) time(level);
    // The quickest of several, day and night in turn: a machine that is busy for a while says nothing of the rule. A rule
    // that costs too much does so in every round.
    let [day, night] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
    for (let round = 0; round < 40 && (round < 5 || night / day >= 1.5); round++) {
      day = Math.min(day, time(DAY));
      night = Math.min(night, time(NIGHT));
    }
    expect(night / day).toBeLessThan(1.5);
  });
});

describe('what a tower is worth by night', () => {
  const rich = (): State => ({ ...newGame(NIGHT), gold: [10_000] });

  it('is less in the dark, and more again beside a lamp', () => {
    const [night, day] = [createTrials(NIGHT), createTrials(DAY)];
    // Of the first wave an arrow more or less fells the same.
    const [dark, lit] = [rich(), rich()].map((state) => ({ ...state, wave: 7 })) as [State, State];
    const beside = spots(map).filter((cell) => hexKey(cell) !== hexKey(spot));
    for (const cell of beside.slice(0, 3)) build(NIGHT, lit, 'lamp', cell, 2);
    for (const kind of ['arrow', 'cannon'] as const) {
      const byDay = day.worthOf(dark, spot, kind, 1);
      const inDark = night.worthOf(dark, spot, kind, 1);
      const inLight = night.worthOf(lit, spot, kind, 1);
      expect(inDark.crowd, kind).toBeLessThan(0.95 * byDay.crowd);
      // Plate takes the same from less: against those who wear it the dark counts twice.
      expect(inDark.large, kind).toBeLessThan(0.7 * byDay.large);
      for (const line of LINE_IDS) {
        expect(inLight[line], `${kind}, ${line}`).toBeGreaterThanOrEqual(inDark[line]);
        expect(inLight[line], `${kind}, ${line}`).toBeLessThanOrEqual(byDay[line]);
      }
      expect(inLight.large, kind).toBeGreaterThan(1.2 * inDark.large);
    }
  });

  it('is nothing for the lamp itself, which is told by the road it lights', () => {
    const { worthOf } = createTrials(NIGHT);
    expect(worthOf(rich(), spot, 'lamp', 2)).toEqual({ crowd: 0, armour: 0, large: 0 });
    const lights = TOWERS.lamp.map(({ light }) => roadSeen(NIGHT, spot, light));
    expect(lights).toEqual(lights.toSorted((a, b) => a - b));
    expect(lights[0]).toBeGreaterThan(3);
  });

  it('knows a lamp that stands farther off than its neighbours, as soon as its light falls on their road', () => {
    const { worthOf } = createTrials(NIGHT);
    const reach = TOWERS.arrow[2]?.range ?? 0;
    const seen = ROAD.cells.filter((cell) => gap(cell, spot) * UNIT * UNIT <= reach * reach);
    const far = spots(map).find(
      (cell) =>
        gap(cell, spot) > 16 && seen.some((road) => gap(cell, road) * UNIT * UNIT <= (TOWERS.lamp[2]?.light ?? 0) ** 2),
    ) as Hex;
    expect(far, 'there is such a cell').toBeDefined();
    const state = rich();
    const before = worthOf(state, spot, 'arrow', 2);
    build(NIGHT, state, 'lamp', far, 2);
    expect(worthOf(state, spot, 'arrow', 2).crowd).toBeGreaterThan(before.crowd);
  });
  const gap = (a: Hex, b: Hex) => lengthSquared(a.q - b.q, a.r - b.r);
});
