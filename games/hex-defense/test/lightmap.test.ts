// The light one sees by night (client/scene/lighting.ts) is the light the rules count with (rules/light.ts).
import {
  type BufferGeometry,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  ShaderLib,
  type WebGLRenderer,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chance } from '../bots/chance.ts';
import { boundsOf } from '../client/scene/camera.ts';
import { createLightMap, DOTS, type LightMap } from '../client/scene/lighting.ts';
import { createLight, type Night, needsLight, noNight } from '../client/scene/lightmap.ts';
import { NIGHT_HERE } from '../client/scene/materials.ts';
import { toWorld } from '../client/scene/place.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import { command, newGame, type State } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { litBy } from '../rules/light.ts';
import type { GameMap } from '../rules/map.ts';
import { spots } from './bot.ts';
import { landOf, sceneOn } from './drawing.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

afterEach(() => void vi.unstubAllGlobals());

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

const lightOn = (map: GameMap): LightMap & { readonly night: Night } => {
  const night = noNight();
  return Object.assign(createLightMap(map, boundsOf(map), night), { night });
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
    light.show(towers, 1000);
    // One that shoots was raised, and lights no farther.
    light.show(
      towers.map((tower) => (tower.kind === 'lamp' ? tower : { ...tower, level: 2 })),
      1000,
    );
    expect([image.version, light.turning]).toEqual([version, false]);
    light.show(towers.slice(1));
    expect(image.version).toBeGreaterThan(version);
    expect(light.turning).toBe(false);
  });

  it.each(['nga-ba', 'song-cau'])('painted in parts is the same as painted whole, dot by dot: %s', (name) => {
    const land = landOf(name);
    const level: Level = { ...FIRST_LEVEL, map: land, towers: ['arrow', 'cannon', 'frost', 'lamp'] };
    const state: State = { ...newGame(level), gold: [1_000_000] };
    const free = spots(land);
    const light = lightOn(land);
    const roll = chance(7);
    const pick = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)] as T;
    const dotsOf = ({ night }: { readonly night: Night }) => night.litMap.value?.image.data as Uint8Array;
    /** How lit and how warm each dot is: at last, or as it is seen now. */
    const read = (dots: Uint8Array, turn: number) => {
      const seen = new Uint8Array(dots.length / 2);
      for (let i = 0; i < seen.length; i++)
        seen[i] = Math.round((dots[i * 2] as number) * turn + (dots[i * 2 + 1] as number) * (1 - turn));
      return seen;
    };
    const seen = () => read(dotsOf(light), light.night.litTurn.value);
    const farthest = (one: Uint8Array, other: Uint8Array) => {
      let most = 0;
      for (let i = 0; i < one.length; i++) most = Math.max(most, Math.abs((one[i] as number) - (other[i] as number)));
      return most;
    };

    light.show(state.towers);
    let [now, raised, sold] = [1000, 0, 0];
    for (let i = 0; i < 70; i++) {
      const { q, r } = (roll() < 0.6 && pick(state.towers)) || pick(free);
      const at = { player: 0, q, r };
      const isTaken = state.towers.some((tower) => tower.q === q && tower.r === r);
      if (!isTaken) command(level, state, { type: 'build', ...at, kind: pick([...level.towers, 'lamp']) });
      else if (roll() < 0.7) raised += Number(command(level, state, { type: 'upgrade', ...at }));
      else sold += Number(command(level, state, { type: 'sell', ...at }));
      const before = seen();
      light.show(state.towers, now);
      expect(farthest(seen(), before), `${i}: nothing jumps`).toBeLessThanOrEqual(1);
      const whole = lightOn(land);
      whole.show(state.towers);
      expect(farthest(read(dotsOf(light), 1), read(dotsOf(whole), 1)), `${i}: it is where it shall be`).toBe(0);
      // The next order comes in the middle of this change, or after it.
      now += pick([60, 150, 1000]);
      light.turn(now);
    }
    expect(Math.min(raised, sold, state.towers.length)).toBeGreaterThan(5);
  });
});

describe('what paints it', () => {
  const lamps = [lampAt(spots(HOME)[0] as Hex)];

  it('may not come: the night is the same all over then, and it is asked for again', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const shows = vi.fn();
    const light = createLight(HOME, boundsOf(HOME), shows);
    network.isGone = true;
    await light.load();
    light.show(lamps, 1000);
    light.turn(1000);
    expect([light.night.litMap.value, light.turning]).toEqual([null, false]);
    expect(warn).toHaveBeenCalledOnce();
    expect(shows).not.toHaveBeenCalled();
    network.isGone = false;
    await light.load();
    await light.load();
    light.show(lamps, 2000);
    expect(light.night.litMap.value).not.toBeNull();
    expect(shows).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('is there at once for the next land', async () => {
    await createLight(HOME, boundsOf(HOME), () => {}).load();
    const shows = vi.fn();
    void createLight(HOME, boundsOf(HOME), shows).load();
    expect(shows, 'before its first picture').toHaveBeenCalledOnce();
  });

  it('is sought beforehand for a land that has a night, or a lamp to build', async () => {
    for (const level of LEVELS) {
      const isDark = level.look.hours.some(({ hour }) => hour === 'night');
      expect([level.id, needsLight(level)]).toEqual([level.id, isDark || level.towers.includes('lamp')]);
    }
    expect(needsLight(FIRST_LEVEL)).toBe(false);
    expect(needsLight({ ...FIRST_LEVEL, towers: ['arrow', 'lamp'] })).toBe(true);

    vi.resetModules();
    const { createLight, seekLight } = await import('../client/scene/lightmap.ts');
    await seekLight();
    const shows = vi.fn();
    void createLight(HOME, boundsOf(HOME), shows).load();
    expect(shows, 'before its first picture').toHaveBeenCalledOnce();
  });

  it('makes nothing for a land that was left meanwhile', async () => {
    const shows = vi.fn();
    vi.resetModules();
    const { createLight } = await import('../client/scene/lightmap.ts');
    const light = createLight(HOME, boundsOf(HOME), shows);
    const coming = light.load();
    light.dispose();
    await coming;
    expect([light.night.litMap.value, shows.mock.calls.length]).toEqual([null, 0]);
  });
});

describe('the shaders of a night', () => {
  /** What Three.js would hand to the card for all that is in a scene. */
  const textsOf = (scene: Object3D) => {
    const texts: string[] = [];
    scene.traverse((each) => {
      const { material } = each as Mesh<BufferGeometry, Material>;
      const isLambert = material instanceof MeshLambertMaterial;
      if (!isLambert && !(material instanceof MeshBasicMaterial)) return;
      const { vertexShader, fragmentShader } = ShaderLib[isLambert ? 'lambert' : 'basic'];
      const shader = { vertexShader, fragmentShader, uniforms: {} };
      material.onBeforeCompile(shader as unknown as Parameters<Material['onBeforeCompile']>[0], {} as WebGLRenderer);
      texts.push(shader.vertexShader + shader.fragmentShader);
    });
    return texts;
  };

  it('are those of the day until it is here, and then land, sea and who walks read where it is light', async () => {
    const { scene, last } = sceneOn(HOME);
    scene.draw(newGame(FIRST_LEVEL), 1, 0, undefined);
    const picture = last.scene;
    const marked = textsOf(picture).filter((text) => text.includes(NIGHT_HERE)).length;
    expect(marked, 'the land and the sea').toBeGreaterThan(1);
    expect(textsOf(picture).join()).not.toContain('litAt');
    await scene.loadLight();
    const after = textsOf(picture);
    expect(after.join()).not.toContain(NIGHT_HERE);
    expect(after.filter((text) => text.includes('litAt(vSpot'))).toHaveLength(marked);
    expect(after.some((text) => text.includes('litAt(instanceMatrix'))).toBe(true);
    for (const text of after.filter((text) => text.includes('byNight('))) {
      for (const needed of ['vec3 worn =', 'uniform sampler2D byDay', 'uniform float dark'])
        expect(text).toContain(needed);
    }
  });
});
