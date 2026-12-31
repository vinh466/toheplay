// A scene without a graphics card, and what its last picture had: for the tests of the scene and of the camera.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Camera, DirectionalLight, InstancedMesh, Mesh, Scene, type WebGLRenderer } from 'three';
import { vi } from 'vitest';
import { ENEMY_LOOKS } from '../client/scene/looks.ts';
import type { Monster } from '../client/scene/monsters.ts';
import type { Pieces } from '../client/scene/pieces.ts';
import { readMonster, readPieces } from '../client/scene/reader.ts';
import { createScene } from '../client/scene/scene.ts';
import { ENEMIES, type EnemyKind } from '../content/units.ts';
import type { GameMap } from '../rules/map.ts';
import { BAKED } from '../tools/bake.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

const bytesOf = (path: string): ArrayBuffer => Uint8Array.from(readFileSync(path)).buffer;
const KINDS = Object.keys(ENEMIES) as EnemyKind[];
export const monsters = Object.fromEntries(
  await Promise.all(
    KINDS.map(async (kind) => [kind, await readMonster(bytesOf(fileURLToPath(ENEMY_LOOKS[kind].file)))] as const),
  ),
) as Readonly<Record<EnemyKind, Monster>>;
export const pieces: Pieces = { ...(await readPieces(bytesOf(BAKED))), monsters };

/** The land of a sketch. */
export function landOf(name: string): GameMap {
  const land = sketches().find((sketch) => sketch.name === `${name}.json`);
  if (!land) throw new Error(`no land ${name}`);
  return levelOn(land.map).map;
}

/** It stands in for the page: take that back after each test with `vi.unstubAllGlobals`. */
export function sceneOn(map: GameMap, { calm = false } = {}) {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  vi.stubGlobal('window', { devicePixelRatio: 3 });
  const seen = { dots: 0, shadows: 0, near: 0, far: 0, cast: false };
  /** The camera, the scene and the sun of the last picture. */
  const last = { camera: new Camera(), scene: new Scene(), sun: new DirectionalLight() };
  const box = { left: 0, top: 0, width: 600, height: 800 };
  const renderer = {
    setPixelRatio: (dots: number) => {
      seen.dots = dots;
    },
    getPixelRatio: () => seen.dots,
    setSize: () => {},
    domElement: { getBoundingClientRect: () => box },
    render: (scene: Scene, camera: Camera) => {
      Object.assign(last, { camera, scene });
      const suns = scene.children.filter((each) => each instanceof DirectionalLight);
      if (suns[0]) last.sun = suns[0];
      seen.shadows = suns.filter((each) => each.castShadow).length;
      seen.cast = suns.some(({ shadow }) => shadow.needsUpdate);
      // As the real one does when it has drawn them.
      for (const { shadow } of suns) shadow.needsUpdate = false;
      const land = scene.children.filter(
        (each) => each instanceof Mesh && !(each instanceof InstancedMesh) && each.castShadow,
      );
      // Both shapes are in each mesh, the near one first.
      const starts = land.map((each) => (each as Mesh).geometry.drawRange.start);
      seen.near = starts.filter((start) => start === 0).length;
      seen.far = starts.length - seen.near;
    },
  } as unknown as WebGLRenderer;
  const scene = createScene(renderer, { map, season: 'green', pieces, calm, onSky: () => {} });
  scene.setHour('day');
  return { scene, seen, last, box };
}
