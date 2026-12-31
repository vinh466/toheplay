// The light one sees by night (client/scene/lighting.ts) is the light the rules count with (rules/light.ts).
import { describe, expect, it, vi } from 'vitest';
import { boundsOf } from '../client/scene/camera.ts';
import { createLightMap, DOTS, type LightMap } from '../client/scene/lighting.ts';
import { createLight, type Night, noNight } from '../client/scene/lightmap.ts';
import { toWorld } from '../client/scene/place.ts';
import type { State } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import { litBy } from '../rules/light.ts';
import type { GameMap } from '../rules/map.ts';
import { spots } from './bot.ts';
import { landOf } from './drawing.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

const network = vi.hoisted(() => ({ isGone: false }));
vi.mock('../client/scene/lighting.ts', async (load) => {
  const real = await load<typeof import('../client/scene/lighting.ts')>();
  return {
    ...real,
    createLightMap: (...of: Parameters<typeof real.createLightMap>) => {
      if (network.isGone) throw new Error('gone');
      return real.createLightMap(...of);
    },
  };
});

type Towers = State['towers'];
const lampAt = ({ q, r }: Hex, level = 0): Towers[number] => ({
  ...{ q, r, kind: 'lamp', level, player: 0, spent: 0, cooldown: 0 },
});
/** Lamps of all levels here and there, and one that shoots, which has a lantern too. */
const towersOn = (map: GameMap): Towers => {
  const free = spots(map).filter((_, i) => i % 11 === 0);
  return free.slice(0, 7).map((hex, i) => (i === 6 ? { ...lampAt(hex), kind: 'arrow' } : lampAt(hex, i % 3)));
};

/** What a shader reads there: how lit and how warm, 0 to 1. */
function read({ night }: { readonly night: Night }, { x, z }: { x: number; z: number }): { lit: number; warm: number } {
  const { x: left, y: top, z: across, w: down } = night.litArea.value;
  const dots = night.litMap.value?.image.data as Uint8Array;
  const [column, row] = [(x - left) * across * DOTS - 0.5, (z - top) * down * DOTS - 0.5];
  const [i, j] = [Math.floor(column), Math.floor(row)];
  const turn = night.litTurn.value;
  const between = (k: number) => {
    const at = (right: number, below: number) => {
      const dot = ((j + below) * DOTS + i + right) * 4 + k;
      return ((dots[dot] as number) * turn + (dots[dot + 1] as number) * (1 - turn)) / 255;
    };
    const [a, b] = [column - i, row - j];
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
  return { lit: between(0), warm: between(2) };
}

const lightOn = (map: GameMap, isLate = false): LightMap & { readonly night: Night } => {
  const night = noNight();
  return Object.assign(createLightMap(map, boundsOf(map), night, isLate), { night });
};
const HOME = landOf('nga-ba');

describe('the light on the ground', () => {
  it.each(sketches())('lies on the cells that are lit, and on no other: $name', ({ map: cells }) => {
    const { map } = levelOn(cells);
    const towers = towersOn(map);
    const light = lightOn(map);
    light.show(towers);
    const lit = litBy(map, towers);
    const wrong = map.cells.filter((cell) => {
      const { x, z } = toWorld(cell.q, cell.r);
      const places = [0, 1, 2, 3, 4, 5].map((side) => {
        const turn = (side + 0.5) * (Math.PI / 3);
        return { x: x + 0.6 * Math.cos(turn), z: z + 0.6 * Math.sin(turn) };
      });
      return [{ x, z }, ...places].some((place) => read(light, place).lit > 0.5 !== lit.has(hexKey(cell)));
    });
    expect(wrong.map(hexKey)).toEqual([]);
    expect(map.cells.some((cell) => lit.has(hexKey(cell)))).toBe(true);
    expect(map.cells.some((cell) => !lit.has(hexKey(cell)))).toBe(true);
  });

  it('is warmest beside the lamp, and never colder for a second one', () => {
    const light = lightOn(HOME);
    const [first, second] = [spots(HOME)[0], spots(HOME)[1]] as [Hex, Hex];
    const { x, z } = toWorld(first.q, first.r);
    light.show([lampAt(first, 2)]);
    const warm = [0, 1, 2, 3, 4, 5].map((away) => read(light, { x: x + away, z }).warm);
    expect(warm).toEqual(warm.toSorted((a, b) => b - a));
    expect(warm[0]).toBeGreaterThan(0.9);
    light.show([lampAt(first, 2), lampAt(second, 2)]);
    for (const [away, before] of warm.entries())
      expect(read(light, { x: x + away, z }).warm).toBeGreaterThanOrEqual(before - 0.01);
  });

  it('comes in a moment and goes in one, and starts again from what is seen', () => {
    const light = lightOn(HOME);
    const lamp = spots(HOME).at(-1) as Hex;
    const there = () => read(light, toWorld(lamp.q, lamp.r)).lit;
    light.show([], 1000);
    expect([there(), light.turning]).toEqual([0, false]);
    light.show([lampAt(lamp)], 2000);
    expect([there(), light.turning]).toEqual([0, true]);
    light.turn(2150);
    const half = there();
    expect(half).toBeCloseTo(0.5, 1);
    // Sold again before it was all there.
    light.show([], 2150);
    expect(there()).toBeCloseTo(half, 1);
    light.turn(2450);
    expect([there(), light.turning]).toEqual([0, false]);
  });

  it('is painted only when an order changed something, and at once where nothing shall move', () => {
    const light = lightOn(HOME);
    const towers = towersOn(HOME);
    const image = light.night.litMap.value as NonNullable<Night['litMap']['value']>;
    light.show(towers);
    const { version } = image;
    light.show(towers);
    expect(image.version).toBe(version);
    light.show([...towers]);
    expect(image.version).toBeGreaterThan(version);
    expect(light.turning).toBe(false);
  });

  it('comes slowly on a land that was seen in the dark before', () => {
    const light = lightOn(HOME, true);
    const lamp = spots(HOME)[0] as Hex;
    light.show([lampAt(lamp)], 1000);
    expect([read(light, toWorld(lamp.q, lamp.r)).lit, light.turning]).toEqual([0, true]);
    light.turn(1300);
    expect([read(light, toWorld(lamp.q, lamp.r)).lit, light.turning]).toEqual([1, false]);
  });
});

describe('what paints it', () => {
  const lamps = [lampAt(spots(HOME)[0] as Hex)];

  it('may not come: the night is dark then, and it is asked for again', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const light = createLight(HOME, boundsOf(HOME));
    network.isGone = true;
    await light.load();
    light.show(lamps, 1000);
    light.turn(1000);
    expect([light.night.litMap.value, light.turning]).toEqual([null, false]);
    expect(warn).toHaveBeenCalledOnce();
    network.isGone = false;
    await light.load();
    await light.load();
    light.show(lamps, 2000);
    expect(light.turning, 'the lamps go on slowly').toBe(true);
    expect(light.night.litMap.value).not.toBeNull();
    warn.mockRestore();
  });

  it('makes nothing for a land that was left meanwhile', async () => {
    const light = createLight(HOME, boundsOf(HOME));
    const coming = light.load();
    light.dispose();
    await coming;
    expect(light.night.litMap.value).toBeNull();
  });
});
