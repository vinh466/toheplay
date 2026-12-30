// What the Studio's view rests on: a land in its frame, looked at by the game's own scene.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boundsOf } from '../client/scene/camera.ts';
import { SEA, surfaceAt, toWorld } from '../client/scene/place.ts';
import { newGame } from '../rules/game.ts';
import { fromOffset, sameHex, toOffset } from '../rules/hex.ts';
import type { GameMap } from '../rules/map.ts';
import { createAim } from '../studio/view/aim.ts';
import { framed } from '../studio/view/framed.ts';
import { landOf, sceneOn } from './drawing.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const FRAME = { columns: 40, rows: 44 };
const cornersOf = (map: GameMap) => {
  const { left, right, top, bottom } = boundsOf(map);
  return { left, right, top, bottom };
};
const state = newGame(
  levelOn((sketches().find(({ name }) => name === 'nga-ba.json') as ReturnType<typeof sketches>[number]).map),
);

describe('a land in its frame', () => {
  const land = landOf('nga-ba');

  it('has the same limits whatever its coast is, and is the same land', () => {
    const keep = toOffset(land.keep);
    const [whole, bare] = [framed(land, FRAME, keep), framed(undefined, FRAME, keep)];
    expect(cornersOf(whole)).toEqual(cornersOf(bare));
    expect(boundsOf(whole).highest).toBe(boundsOf(land).highest);
    expect(whole.byKey).toBe(land.byKey);
    expect(bare.byKey.size).toBe(0);
  });

  it('is looked at from the same place when its coast is another, and when the drawing grows', () => {
    const keep = toOffset(land.keep);
    const wider = { columns: FRAME.columns + 5, rows: FRAME.rows + 2 };
    const seen = (map: GameMap | undefined, frame: typeof FRAME) => {
      const { scene } = sceneOn(framed(map, frame, keep), { calm: true });
      scene.resize(660, 700);
      // To the left and near the edge, where a view is held back first.
      scene.view.set({ x: 22, z: 20, cell: 32 });
      scene.draw({ ...state, towers: [], foes: [], shots: [] }, 0, 0, undefined);
      const at = scene.onScreen(5, 5, 0);
      scene.dispose();
      return { view: scene.view.view, at };
    };
    const first = seen(land, FRAME);
    expect(first.view).toEqual({ x: 22, z: 20, cell: 32 });
    expect(seen(undefined, FRAME)).toEqual(first);
    expect(seen(land, wider)).toEqual(first);
  });

  it('draws nothing at the corners of the frame', () => {
    const { scene } = sceneOn(framed(land, FRAME, toOffset(land.keep)), { calm: true });
    scene.resize(660, 700);
    scene.view.showWhole();
    const { q, r } = fromOffset(-3, -3);
    const corner = toWorld(q, r);
    const { x, y } = scene.onScreen(corner.x, corner.z, SEA);
    expect(scene.pick(x, y, [])).toBeUndefined();
  });
});

describe('where the pointer aims', () => {
  it('is the cell that the game picks, and the sea where there is no land', () => {
    const land = landOf('nga-ba');
    const whole = framed(land, FRAME, toOffset(land.keep));
    const { scene } = sceneOn(whole, { calm: true });
    const [width, height] = [660, 700];
    scene.resize(width, height);
    scene.view.set({ x: 22, z: 20, cell: 32 });
    scene.draw({ ...state, towers: [], foes: [], shots: [] }, 0, 0, undefined);
    const aim = createAim();
    aim.look(scene.view.view, width, height, boundsOf(whole));
    const heightOf = (hex: { q: number; r: number }) => surfaceAt(land, hex);
    const seen = { land: 0, sea: 0, hidden: 0 };
    for (let row = 0; row < FRAME.rows; row++) {
      for (let column = 0; column < FRAME.columns; column++) {
        const hex = fromOffset(column, row);
        const at = aim.pointOf(hex, heightOf(hex));
        if (at.x < 0 || at.y < 0 || at.x > width || at.y > height) continue;
        const { x, z } = toWorld(hex.q, hex.r);
        const its = scene.onScreen(x, z, heightOf(hex));
        expect(at.x).toBeCloseTo(its.x, 3);
        expect(at.y).toBeCloseTo(its.y, 3);
        const found = aim.cellAt(at, heightOf);
        if (!sameHex(found, hex)) {
          // Only higher land before it can hide a cell.
          expect(heightOf(found)).toBeGreaterThan(heightOf(hex));
          seen.hidden += 1;
        } else if (land.byKey.has(`${hex.q},${hex.r}`)) {
          expect(scene.pick(at.x, at.y, [])).toMatchObject(hex);
          seen.land += 1;
        } else seen.sea += 1;
      }
    }
    expect(seen.land).toBeGreaterThan(60);
    expect(seen.sea).toBeGreaterThan(60);
    expect(seen.hidden).toBeLessThan(20);
  });
});
