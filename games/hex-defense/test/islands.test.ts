// The sea of islands without a graphics card: what it costs a picture, where things are, and that all of it goes away.
import {
  type BufferGeometry,
  type Camera,
  type Material,
  Mesh,
  type Scene,
  type ShaderMaterial,
  Texture,
  type WebGLRenderer,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seaRoom } from '../client/hud/journey-where.ts';
import { createIslands } from '../client/scene/islands.ts';
import { createStock, mainHour } from '../client/scene/isle.ts';
import { standIns } from '../client/scene/pieces.ts';
import { LEVELS } from '../content/levels.ts';
import type { Level } from '../rules/level.ts';
import { campaignOf } from './lands.ts';
import { sketches } from './sketches.ts';

const PHONE = { width: 390, height: 844, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };
const SIDE = { ...PHONE, width: 844, height: 390 };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function sail(count: number, glass = PHONE, calm = true) {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  /** Each picture is one of the sea, and then one of each island. */
  let last: { readonly scene: Scene; readonly camera: Camera }[] = [];
  const renderer = {
    autoClear: true,
    clearDepth: () => {},
    render(scene: Scene, camera: Camera) {
      if (scene.background) last = [];
      last.push({ scene, camera: camera.clone() });
    },
  } as unknown as WebGLRenderer;
  const pieces = standIns();
  const stock = createStock({ pieces: () => pieces, isFine: () => true, changed: () => {} });
  const shores = campaignOf(count, sketches()).map((land, i) => ({ land, isOpen: i < 3 }));
  const islands = createIslands(renderer, shores, { calm, stock, onSky: () => {} });
  islands.resize(glass.width, glass.height, seaRoom(glass), glass.measure, glass.height > glass.width);
  islands.goTo(0);
  /** Goes on until nothing is on its way and all that is seen is made. */
  const rest = () => {
    for (let now = 20; islands.busy && now < 100_000; now += 20) islands.draw(now);
  };
  rest();
  return { islands, stock, rest, seen: () => last, isle: (index: number) => stock.of(shores[index]?.land as Level) };
}
const meshesOf = (scene: Scene) => scene.children.filter((one): one is Mesh => one instanceof Mesh && one.visible);
/** What lies over the water of an island: the one thing of it that drifts. */
const mistOf = (scene: Scene) =>
  scene.children.find((one) => 'drift' in (((one as Mesh).material as ShaderMaterial | undefined)?.uniforms ?? {})) as
    | Mesh<BufferGeometry, ShaderMaterial>
    | undefined;
const all = (seen: readonly { readonly scene: Scene }[]) => seen.flatMap(({ scene }) => meshesOf(scene));

describe('the sea of islands', () => {
  it('costs a picture little, however many islands there are', () => {
    for (const count of [1, 2, 16]) {
      const { islands, rest, seen } = sail(count);
      islands.goTo(Math.floor(count / 2));
      rest();
      // The sea and the way; then of each island the land, its water, its mist and its lights.
      const meshes = all(seen());
      expect(meshes.length).toBeGreaterThan(3);
      expect(meshes.length).toBeLessThanOrEqual(24);
      const triangles = meshes.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? 0) / 3, 0);
      // The budget of a picture is 350,000 (docs/product/games/hex-defense.md).
      expect(triangles).toBeLessThan(120_000);
    }
  });

  it('makes an island a step at a time, the one in the middle first, and only those near by', () => {
    const lands = campaignOf(16, sketches());
    const pieces = standIns();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    const stock = createStock({ pieces: () => pieces, isFine: () => true, changed: () => {} });
    const ready = () => lands.flatMap((land, i) => (stock.of(land).isReady ? [i] : []));
    let steps = 0;
    while (!stock.makeReady(lands, 5, 0)) steps++;
    expect(steps).toBeGreaterThan(3);
    expect(ready()).toEqual([5]);
    for (let i = 0; i < 2000; i++) stock.makeReady(lands, 5, 0);
    expect(ready()).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(stock.makeReady(lands, 5, 0)).toBe(false);
    // Far from there they go again.
    for (let i = 0; i < 2000; i++) stock.makeReady(lands, 15, 0);
    expect(ready()).toEqual([8, 12, 13, 14, 15]);
  });

  it('gives back every shape and paint of the sea, and of the islands what the graphics card holds', () => {
    const { islands, seen } = sail(16);
    const [sea, ...isles] = seen();
    const waiting = new Set<object>();
    const wait = (one: BufferGeometry | Material) => {
      waiting.add(one);
      (one as BufferGeometry).addEventListener('dispose', () => waiting.delete(one));
    };
    for (const { geometry, material } of all(sea ? [sea] : []))
      for (const one of [geometry, material as Material]) wait(one);
    for (const { geometry } of all(isles)) wait(geometry);
    // Two shapes and two paints of the sea, and the land and the water of the chosen island and of the next.
    expect(waiting.size).toBeGreaterThanOrEqual(8);
    islands.dispose();
    expect(waiting.size).toBe(0);
  });

  it('gives back the pictures of each island too', () => {
    const { islands, seen } = sail(16);
    const [, ...isles] = seen();
    const gone = vi.spyOn(Texture.prototype, 'dispose').mock.contexts;
    islands.dispose();
    for (const { scene } of isles) {
      // Its shader is told of them when it is made.
      const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' };
      const [land] = meshesOf(scene);
      (land?.material as Material | undefined)?.onBeforeCompile(shader as never, {} as never);
      expect(gone, 'its colours').toContain(shader.uniforms.palette?.value);
      expect(gone, 'those that lamplight shows').toContain(shader.uniforms.byDay?.value);
      expect(gone, 'the way to its shore').toContain(mistOf(scene)?.material.uniforms.shore?.value);
    }
  });

  it('lays mist over what is closed, and only there; without motion it does not drift', () => {
    for (const calm of [true, false]) {
      const { islands, isle, rest, seen } = sail(16, PHONE, calm);
      islands.goTo(2);
      rest();
      islands.drift(200_000);
      islands.drift(201_000);
      // The first three are open.
      const misty = (index: number) => mistOf(isle(index).scene);
      expect(seen().length).toBeGreaterThan(3);
      expect([1, 2, 3].map((index) => misty(index)?.visible)).toEqual([false, false, true]);
      const drifted = misty(3)?.material.uniforms.drift?.value;
      if (calm) expect(drifted).toBe(0);
      else expect(drifted).toBeGreaterThan(0);
    }
  });

  it('shows each land at the hour most of its waves are fought in', () => {
    const { look, waves } = LEVELS[0] as (typeof LEVELS)[number];
    const at = (...hours: (typeof look)['hours'][number][]) => mainHour({ waves, look: { ...look, hours } });
    expect(at({ from: 0, hour: 'day' }, { from: waves.length - 2, hour: 'night' })).toBe('day');
    expect(at({ from: 0, hour: 'day' }, { from: 2, hour: 'night' })).toBe('night');
    expect(at({ from: 0, hour: 'day' }, { from: waves.length / 2, hour: 'dusk' })).toBe('day');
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

  it('knows where the middle of an island is, for the way down to it', () => {
    const { islands } = sail(16);
    islands.goTo(5);
    const { x, y } = islands.middleOf(5);
    expect(islands.under(x, y)).toBe(5);
    expect((islands.places()[5]?.y ?? 0) > y).toBe(true);
  });
});
