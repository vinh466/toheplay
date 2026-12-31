// The sea of islands without a graphics card: what it costs a picture, where things are, and that all of it goes away.
import { type BufferGeometry, InstancedMesh, type Material, type Scene, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { seaRoom } from '../client/hud/journey-where.ts';
import { createIslands } from '../client/scene/islands.ts';
import { campaignOf } from './lands.ts';
import { sketches } from './sketches.ts';

const PHONE = { width: 390, height: 844, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };
const SIDE = { ...PHONE, width: 844, height: 390 };

function sail(count: number, glass = PHONE, calm = true) {
  const scenes: Scene[] = [];
  const renderer = { render: (scene: Scene) => scenes.push(scene) } as unknown as WebGLRenderer;
  const shores = campaignOf(count, sketches()).map(({ map, look }, i) => ({
    ...{ map, season: look.season, isOpen: i < 3, lit: i % 3 },
  }));
  const islands = createIslands(renderer, shores, { calm, onSky: () => {} });
  islands.resize(glass.width, glass.height, seaRoom(glass), glass.measure, glass.height > glass.width);
  islands.goTo(0);
  islands.draw(1);
  return { islands, scene: scenes[0] as Scene };
}
const meshesOf = (scene: Scene) => scene.children.filter((one) => one instanceof InstancedMesh);

describe('the sea of islands', () => {
  it('costs a picture as many draws as there are kinds of things, however many islands there are', () => {
    for (const count of [1, 2, 16]) {
      const meshes = meshesOf(sail(count).scene);
      expect(meshes.length).toBeGreaterThan(4);
      expect(meshes.length).toBeLessThanOrEqual(8);
      const triangles = meshes.reduce((sum, mesh) => {
        const { index, attributes, drawRange } = mesh.geometry as BufferGeometry;
        const all = index?.count ?? attributes.position?.count ?? 0;
        return sum + (Math.min(all, drawRange.count) / 3) * mesh.count;
      }, 0);
      // The budget of a picture is 350,000 (docs/product/games/hex-defense.md).
      expect(triangles).toBeLessThan(200_000);
    }
  });

  it('gives back every mesh, shape and paint', () => {
    const { islands, scene } = sail(16);
    const waiting = new Set<object>();
    for (const mesh of meshesOf(scene) as InstancedMesh[])
      for (const one of [mesh, mesh.geometry as BufferGeometry, mesh.material as Material]) {
        waiting.add(one);
        (one as BufferGeometry).addEventListener('dispose', () => waiting.delete(one));
      }
    expect(waiting.size).toBeGreaterThan(10);
    islands.dispose();
    expect(waiting.size).toBe(0);
  });

  it('puts the chosen one in sight, finds it under a finger, and comes to rest at another after a drag', () => {
    for (const glass of [PHONE, SIDE]) {
      const { islands } = sail(16, glass);
      for (const index of [0, 5, 15]) {
        islands.goTo(index);
        const { x, y } = islands.places()[index] ?? { x: -1, y: -1 };
        expect(x > 0 && x < glass.width && y > 0 && y < glass.height, `number ${index + 1} on ${glass.width}`).toBe(
          true,
        );
        // Its name is under its near shore.
        expect(islands.under(x, y - 40)).toBe(index);
      }
      islands.goTo(5);
      const [here, next] = [islands.places()[5], islands.places()[6]];
      if (!here || !next) throw new Error('no places');
      islands.drag(here.x - next.x, here.y - next.y);
      expect(islands.nearest(0, 0)).toBe(6);
      // However hard it is thrown, it goes no farther than one island on.
      islands.goTo(5);
      const [right, down] = [here.x - next.x, here.y - next.y];
      expect(islands.nearest(right * 9, down * 9)).toBe(6);
      islands.drag(-9999, 9999);
      expect(islands.nearest(0, 0)).toBe(15);
    }
  });

  it('goes down to an island in its time, and at once for who wants no motion', () => {
    const slow = sail(3, PHONE, false).islands;
    let isThere = false;
    slow.dive(1, () => {
      isThere = true;
    });
    slow.draw(100);
    expect(isThere).toBe(false);
    expect(slow.busy).toBe(true);
    slow.draw(400);
    slow.draw(2000);
    expect(isThere).toBe(true);
    // While the hub has the game stand still, only what is there is drawn: no way comes to its end behind its back.
    const held = sail(3, PHONE, false).islands;
    let ends = 0;
    held.dive(1, () => {
      ends += 1;
    });
    held.draw(100);
    held.resize(SIDE.width, SIDE.height, seaRoom(SIDE), 1, false);
    held.show();
    expect([ends, held.busy]).toEqual([0, true]);
    held.draw(5000);
    expect([ends, held.busy]).toEqual([1, true]);

    let isAtOnce = false;
    sail(3).islands.dive(1, () => {
      isAtOnce = true;
    });
    expect(isAtOnce).toBe(true);
  });
});
