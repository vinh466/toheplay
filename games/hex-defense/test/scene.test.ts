// What of the picture can be looked at without a graphics card. The rest: engines.ts.
import { InstancedMesh, MeshBasicMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { createActors, roomOn } from '../client/scene/actors.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from '../client/scene/looks.ts';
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
    const { actors, crowds, standing } = actorsOn(LEVEL.map);
    const room = roomOn(LEVEL.map);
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
    expect(standing().map((each) => each.count)).toContain(MAX_WAVE);
    const counts = crowds().map((each) => each.count);
    const bursts = kills.length + hits.length;
    // Bars, shots, bursts, pools, halos.
    for (const count of [2 * MAX_WAVE, towers.length, bursts, 2 * towers.length + MAX_WAVE + bursts])
      expect(counts).toContain(count);
    expect(room.puffs).toBeGreaterThanOrEqual(bursts);
  });

  it('counts on a tower that rests longer than its shot flies and than a burst is seen at three times the speed', () => {
    for (const kind of KINDS) {
      for (const { wait, flight } of TOWERS[kind]) {
        expect(flight, kind).toBeLessThanOrEqual(wait);
        // Only a hit on more than one bursts; 320 ms.
        if (TOWERS[kind].every(({ splash }) => splash > 0))
          expect(wait + 1, kind).toBeGreaterThan(0.32 * STEPS_PER_SECOND * 3);
      }
    }
  });
});
