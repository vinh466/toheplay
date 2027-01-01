// The way a boss will go, told once by red arrows.
import { contrastRatio } from '@toheplay/ui/contrast';
import { Color, type InstancedMesh, Matrix4, MeshBasicMaterial, Scene, type Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createActors } from '../client/scene/actors.ts';
import { alongRoad, surfaceAt, toHex } from '../client/scene/place.ts';
import { arrow, arrowAt, COMES, COMES_EDGE, comesAt, FEW, LEADS, RIM, WAY, WAY_EDGE } from '../client/scene/way.ts';
import { levelById } from '../content/levels.ts';
import { leadsOf } from '../rules/entry.ts';
import { type Foe, newGame, type State } from '../rules/game.ts';
import { UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { Road } from '../rules/map.ts';
import { pieces } from './drawing.ts';

const LEVEL = levelById('mong-ngua') as Level;
const [ROAD] = LEVEL.map.roads as [Road];
const LONG = ROAD.length;
/** Those that are seen, and how large each is. */
const arrowsOn = (length: number, distance: number, calm: boolean) =>
  Array.from({ length: length / UNIT + 3 }, (_, i) => ({
    at: (i - 1) * UNIT,
    size: arrowAt(i - 1, length, distance, calm),
  })).filter(({ size }) => size > 0);
/** The middle of those seen, by their size. */
const middleOf = (arrows: ReturnType<typeof arrowsOn>) =>
  arrows.reduce((sum, { at, size }) => sum + at * size, 0) / arrows.reduce((sum, { size }) => sum + size, 0);

describe('the arrows along the road of a boss', () => {
  it('run from the gate to the keep while it comes in, and are gone after', () => {
    const steps = Array.from({ length: 19 }, (_, i) => arrowsOn(LONG, (LEADS * (i + 0.5)) / 19, false));
    const middles = steps.filter((arrows) => arrows.length > 0).map(middleOf);
    expect(middles.length).toBeGreaterThan(16);
    for (const [i, at] of middles.entries()) if (i > 0) expect(at).toBeGreaterThan(middles[i - 1] as number);
    expect(middles[0]).toBeLessThan(2 * UNIT);
    expect(middles.at(-1)).toBeGreaterThan(LONG - 4 * UNIT);
    // Every cell between gate and keep has its turn, and none lies on either.
    const seen = new Set(steps.flatMap((arrows) => arrows.map(({ at }) => at / UNIT)));
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: LONG / UNIT - 1 }, (_, i) => i + 1));
    expect(arrowsOn(LONG, LEADS, false)).toEqual([]);
  });

  it('are a few at once, and lie still on the whole road where motion is not wanted', () => {
    for (let at = 0; at < LEADS; at += 10) expect(arrowsOn(LONG, at, false).length).toBeLessThanOrEqual(9);
    const [first, later] = [arrowsOn(LONG, 0, true), arrowsOn(LONG, LEADS - 1, true)];
    expect(first).toHaveLength(LONG / UNIT - 1);
    expect(later).toEqual(first);
    expect(arrowsOn(LONG, LEADS, true)).toEqual([]);
  });

  it('look up, and their edges too', () => {
    for (const rim of [0, RIM]) {
      const at = arrow(rim).getAttribute('position');
      const corner = (i: number) => new Vector3().fromBufferAttribute(at, i);
      for (let i = 0; i < at.count; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
        expect(b.sub(a).cross(c.sub(a)).y, `side ${i / 3}`).toBeGreaterThan(0);
      }
    }
  });

  it('are seen on a road of any colour and at any hour, by who sees no red as well', () => {
    const [red, edge] = [WAY, WAY_EDGE].map((colour) => `#${colour.getHexString()}`) as [string, string];
    for (let grey = 0; grey <= 255; grey++) {
      const road = `#${grey.toString(16).padStart(2, '0').repeat(3)}`;
      const best = Math.max(contrastRatio(red, road), contrastRatio(edge, road));
      expect({ road, isSeen: best >= 3 }).toEqual({ road, isSeen: true });
    }
  });
});

describe('a boss in the picture', () => {
  const scene = new Scene();
  const [way, other] = [new MeshBasicMaterial(), new MeshBasicMaterial()];
  const materials = { stone: other, smooth: other, flat: way, glowing: other, shade: other, showNight: () => {} };
  const walking = (_: Texture) => new MeshBasicMaterial();
  const actors = createActors(scene, LEVEL.map, pieces, { ...materials, walking }, { value: 1 }, false);
  const flat = () => (scene.children as InstancedMesh[]).filter(({ material, count }) => material === way && count > 0);
  const boss: Foe = { id: 1, kind: 'mother', road: 0, maxHealth: 9, health: 5, distance: UNIT, moved: 0, slow: 0 };
  const show = (foe: Foe) => {
    const state: State = { ...newGame(LEVEL), phase: 'wave', wave: 10, foes: [foe] };
    actors.draw(state, 1, 1000);
    return flat();
  };

  it('has its arrows on the ground of its road while it comes in, and then nothing flat at all', () => {
    const [edges, arrows, ...rest] = show(boss);
    expect(rest).toEqual([]);
    const colourOf = (mesh?: InstancedMesh) => {
      const colour = new Color();
      mesh?.getColorAt(0, colour);
      return colour.getHexString();
    };
    expect([colourOf(edges), colourOf(arrows)]).toEqual([WAY_EDGE.getHexString(), WAY.getHexString()]);
    expect(edges?.count).toBe(arrows?.count);
    const [place, below] = [new Matrix4(), new Matrix4()];
    for (let i = 0; i < (arrows?.count ?? 0); i++) {
      arrows?.getMatrixAt(i, place);
      const { x, y, z } = new Vector3().setFromMatrixPosition(place);
      edges?.getMatrixAt(i, below);
      const edge = new Vector3().setFromMatrixPosition(below);
      expect([edge.x, edge.z]).toEqual([x, z]);
      expect(edge.y).toBeLessThan(y);
      const { q, r } = toHex(x, z);
      expect(ROAD.cells).toContainEqual(expect.objectContaining({ q, r }));
      expect(edge.y).toBeGreaterThan(surfaceAt(LEVEL.map, { q, r }));
      const ahead = new Vector3(0, 0, 0.5).applyMatrix4(place);
      const next = alongRoad(LEVEL.map, ROAD, (ROAD.cells.findIndex((at) => at.q === q && at.r === r) + 1) * UNIT);
      expect(Math.hypot(next.x - ahead.x, next.z - ahead.z)).toBeLessThan(Math.hypot(next.x - x, next.z - z));
    }
    // Its health stands on the glass, not over its head.
    expect(show({ ...boss, distance: LEADS })).toEqual([]);
    expect(show({ ...boss, kind: 'walker', distance: LEADS }).length).toBe(1);
  });
});

describe('the arrows at the gates of the next wave', () => {
  const level = levelById('song-cau') as Level;
  const { map } = level;
  const [pale, edge] = [COMES, COMES_EDGE].map((colour) => `#${colour.getHexString()}`) as [string, string];

  it('are a few, each smaller than the one before, and none lies on a gate or the keep', () => {
    const sizes = Array.from({ length: 12 }, (_, i) => comesAt(i, 30 * UNIT));
    expect(sizes.filter((size) => size > 0)).toHaveLength(FEW);
    expect(sizes[0]).toBe(0);
    for (let i = 2; i <= FEW; i++) expect(sizes[i]).toBeLessThan(sizes[i - 1] as number);
    expect(comesAt(2, 2 * UNIT)).toBe(0);
  });

  it('are pale in violet, far from the red of a boss, and seen on a road of any colour', () => {
    for (let grey = 0; grey <= 255; grey++) {
      const road = `#${grey.toString(16).padStart(2, '0').repeat(3)}`;
      expect(Math.max(contrastRatio(pale, road), contrastRatio(edge, road)), road).toBeGreaterThanOrEqual(2.4);
    }
    const { r, g, b } = COMES_EDGE;
    expect(b).toBeGreaterThan(r);
    expect(contrastRatio(edge, `#${WAY.getHexString()}`)).toBeGreaterThan(1.3);
    expect(g).toBeGreaterThan(WAY.g);
  });

  const [flat, other] = [new MeshBasicMaterial(), new MeshBasicMaterial()];
  const materials = { stone: other, smooth: other, flat, glowing: other, shade: other, showNight: () => {} };
  const walking = (_: Texture) => new MeshBasicMaterial();
  const placesIn = (of: Level, state: State, calm: boolean, now: number) => {
    const root = new Scene();
    const actors = createActors(root, of.map, pieces, { ...materials, walking }, { value: 1 }, calm);
    actors.draw(state, 1, now, { liftOf: () => 0, sees: () => true, isNear: true, leads: leadsOf(of, state) });
    const meshes = (root.children as InstancedMesh[]).filter(({ material, count }) => material === flat && count > 0);
    return meshes.map((mesh) =>
      Array.from({ length: mesh.count }, (_, i) => {
        const [place, colour] = [new Matrix4(), new Color()];
        mesh.getMatrixAt(i, place);
        mesh.getColorAt(i, colour);
        const { x, z } = new Vector3().setFromMatrixPosition(place);
        return { cell: toHex(x, z), colour: `#${colour.getHexString()}`, place: place.elements.join() };
      }),
    );
  };
  const at = (wave: number, more: Partial<State> = {}): State => ({ ...newGame(level), wave, ...more });
  const gatesOf = (wave: number) => [...new Set(level.waves[wave - 1]?.groups.map(({ gate }) => gate))].sort();

  it('lie on the roads from the gates of that wave alone, as long as the game waits for the horn', () => {
    for (let wave = 0; wave < level.waves.length; wave++) {
      const [edges, arrows] = placesIn(level, at(wave), false, 1000);
      expect(edges?.map(({ cell }) => cell)).toEqual(arrows?.map(({ cell }) => cell));
      expect(new Set(arrows?.map(({ colour }) => colour))).toEqual(new Set([pale]));
      expect(new Set(edges?.map(({ colour }) => colour))).toEqual(new Set([edge]));
      const gates = gatesOf(wave + 1);
      const roads = gates.map((gate) => map.roads[map.gates[gate]?.roads[0] as number] as Road);
      for (const { cells } of roads)
        for (const cell of cells.slice(1, FEW + 1)) expect(arrows?.map((one) => one.cell)).toContainEqual(cell);
      expect(arrows).toHaveLength(roads.length * FEW);
    }
    expect(placesIn(level, at(1, { phase: 'wave' }), false, 1000)).toEqual([]);
    expect(placesIn(level, at(level.waves.length, { phase: 'won' }), false, 1000)).toEqual([]);
  });

  it('do not move, for whoever wants motion too', () => {
    const lie = (calm: boolean, now: number) => placesIn(level, at(0), calm, now);
    expect(lie(false, 5000)).toEqual(lie(false, 1000));
    expect(lie(true, 0)).toEqual(lie(false, 1000));
  });

  it('are not there on a land with one gate', () => {
    expect(placesIn(LEVEL, newGame(LEVEL), false, 1000)).toEqual([]);
  });
});
