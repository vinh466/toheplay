// What of the picture can be looked at without a graphics card. The rest: engines.ts.
import {
  BufferGeometry,
  Color,
  DirectionalLight,
  InstancedMesh,
  MeshBasicMaterial,
  Scene,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { SPEEDS } from '../client/save.ts';
import { createActors, PUFF_MS } from '../client/scene/actors.ts';
import { createCrowd } from '../client/scene/crowd.ts';
import { LIGHTS } from '../client/scene/hours.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from '../client/scene/looks.ts';
import { createScene } from '../client/scene/scene.ts';
import { LEVELS } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, STEPS_PER_SECOND, TOWERS, type TowerKind } from '../content/units.ts';
import { newGame, type State } from '../rules/game.ts';
import { MAX_CELLS, MAX_WAVE } from '../rules/level.ts';
import type { Cell, GameMap } from '../rules/map.ts';
import { spots } from './bot.ts';

const LEVEL = LEVELS[0] as (typeof LEVELS)[number];
const KINDS = Object.keys(TOWERS) as TowerKind[];

function actorsOn(map: GameMap) {
  const scene = new Scene();
  const [lit, flat, glowing] = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()];
  const actors = createActors(scene, map, { lit, flat, glowing }, { value: 1 });
  const crowds = () => scene.children.filter((each) => each instanceof InstancedMesh);
  const standing = () => crowds().filter((each) => each.material === lit);
  return { scene, actors, crowds, standing };
}

describe('the looks', () => {
  it('are one for each level of a tower', () => {
    for (const kind of KINDS) expect(TOWER_LOOKS[kind].forms, kind).toHaveLength(TOWERS[kind].length);
  });

  it('are as wide and as high as they say, so a finger finds them', () => {
    for (const kind of KINDS) {
      for (const [level, { stands, turns, top }] of TOWER_LOOKS[kind].forms.entries()) {
        const highest = [{ model: stands, at: 0 }, ...(turns ? [turns] : [])].map(({ model, at }) => {
          const { geometry } = model();
          geometry.computeBoundingBox();
          return at + (geometry.boundingBox?.max.y ?? 0);
        });
        // The flag may stand out.
        expect(Math.max(...highest), `${kind} ${level}`).toBeGreaterThan(top - 0.35);
        expect(Math.max(...highest), `${kind} ${level}`).toBeLessThan(top + 0.55);
      }
    }
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const { geometry } = ENEMY_LOOKS[kind].model();
      geometry.computeBoundingBox();
      expect(geometry.boundingBox?.max.x, kind).toBeCloseTo(1, 0);
      expect(geometry.boundingBox?.min.y, kind).toBeCloseTo(0, 0);
    }
  });
});

describe('the room in the picture', () => {
  /** The largest land a level may have, all grass but the road of the first level. */
  const cells: Cell[] = Array.from({ length: MAX_CELLS }, (_, i) => ({
    q: i % 35,
    r: Math.floor(i / 35),
    ground: 'grass',
  }));
  const large: GameMap = { ...LEVEL.map, cells };

  it('is enough for a tower on every free cell, each kind and level', () => {
    for (const map of [LEVEL.map, large]) {
      const { actors, standing } = actorsOn(map);
      for (const kind of KINDS) {
        for (const level of TOWERS[kind].keys()) {
          const state = newGame(LEVEL);
          state.towers = spots(map).map(({ q, r }) => ({ q, r, kind, level, player: 0, spent: 0, cooldown: 0 }));
          actors.draw(state, 1, 0);
          const drawn = standing()
            .map((each) => each.count)
            .filter((count) => count > 0);
          const parts = TOWER_LOOKS[kind].forms[level]?.turns ? 2 : 1;
          expect(drawn, `${kind} ${level}`).toEqual(Array(parts).fill(state.towers.length));
        }
      }
    }
  });

  it('is enough for the largest wave, every enemy hurt and slowed, and every tower shooting', () => {
    const { actors, crowds } = actorsOn(LEVEL.map);
    const state: State = newGame(LEVEL);
    const at = { q: 0, r: 0 };
    const towers = spots(LEVEL.map);
    state.towers = towers.map(({ q, r }) => ({ q, r, kind: 'cannon', level: 2, player: 0, spent: 0, cooldown: 0 }));
    const shot = { kind: 'cannon', level: 2, player: 0, target: 1, at, fired: 0, lands: 8 } as const;
    state.shots = towers.map(({ q, r }) => ({ ...shot, from: { q, r } }));
    const foe = { kind: 'brute', road: 0, maxHealth: 9, health: 5, distance: 900, moved: 9, slow: 5 } as const;
    state.foes = Array.from({ length: MAX_WAVE }, (_, id) => ({ ...foe, id }));
    const kills = state.foes.map(() => ({ type: 'kill', kind: 'brute', at }) as const);
    const hits = towers.map(() => ({ type: 'hit', kind: 'cannon', at, splash: 900 }) as const);
    actors.show([...kills, ...hits], 1000);
    actors.draw(state, 0.5, 1010);
    expect(actors.busy).toBe(true);
    const [n, wave, bursts] = [towers.length, MAX_WAVE, towers.length + MAX_WAVE];
    // Bastions, guns, their lamplight on the ground and their balls; enemies; two bars each; bursts; every light.
    const expected = [n, n, n, n, wave, 2 * wave, bursts, n + wave + n + bursts];
    const drawn = crowds().flatMap((each) => (each.count > 0 ? [each.count] : []));
    expect(drawn.sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b));
  });

  it('counts on a tower that rests longer than its shot flies and than its burst is seen, at any speed', () => {
    const seen = (PUFF_MS / 1000) * STEPS_PER_SECOND * Math.max(...SPEEDS);
    for (const kind of KINDS) {
      for (const { wait, flight, splash } of TOWERS[kind]) {
        expect(flight, kind).toBeLessThanOrEqual(wait);
        if (splash > 0) expect(wait + 1, kind).toBeGreaterThan(seen);
      }
    }
  });
});

describe('a crowd', () => {
  it('sends what is in the picture to the graphics card, and no more', () => {
    const crowd = createCrowd(new Scene(), new BufferGeometry(), new MeshBasicMaterial(), 9);
    const { instanceMatrix, instanceColor } = crowd.mesh;
    let sent = 0;
    for (const count of [5, 2, 9]) {
      crowd.clear();
      for (let i = 0; i < count; i++) crowd.add(i, 0, 0, new Color('#ffffff'));
      crowd.commit();
      sent += 1;
      for (const values of [instanceMatrix, instanceColor]) {
        expect(values?.version, `${count}`).toBe(sent);
        expect(values?.updateRanges).toEqual([{ start: 0, count: count * (values?.itemSize ?? 0) }]);
      }
    }
  });
});

describe('the hour', () => {
  it('colours every tower and enemy', () => {
    const { actors, standing } = actorsOn(LEVEL.map);
    const colours = () => standing().map((each) => [...each.geometry.getAttribute('color').array.slice(0, 3)]);
    actors.paint(LIGHTS.day);
    const day = colours();
    actors.paint(LIGHTS.night);
    expect(day.length).toBeGreaterThan(10);
    for (const [i, night] of colours().entries()) expect(night).not.toEqual(day[i]);
  });
});

describe('the simple picture', () => {
  it('has no shadows and fewer dots, and the fine one has them again', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    vi.stubGlobal('window', { devicePixelRatio: 3 });
    const seen = { dots: 0, shadows: 0 };
    const renderer = {
      setPixelRatio: (dots: number) => {
        seen.dots = dots;
      },
      setSize: () => {},
      render: (scene: Scene) => {
        seen.shadows = scene.children.filter((each) => each instanceof DirectionalLight && each.castShadow).length;
      },
    } as unknown as WebGLRenderer;
    const scene = createScene(renderer, LEVEL.map, () => {});
    for (const [quality, dots, shadows] of [
      ['fine', 2, 1],
      ['simple', 1.5, 0],
      ['fine', 2, 1],
    ] as const) {
      scene.setQuality(quality);
      scene.resize(300, 400);
      scene.draw(newGame(LEVEL), 1, 0, undefined);
      expect(seen, quality).toEqual({ dots, shadows });
    }
    vi.unstubAllGlobals();
  });
});
