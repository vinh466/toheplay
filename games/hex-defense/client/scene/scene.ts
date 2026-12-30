// The picture of one level: a map of hexagons seen from above at a tilt, drawn with Three.js. It reads the state and
// never changes it; the rules do not know that it exists. It is given a renderer, which outlives it, and `dispose` gives
// back everything it made.
import { NeutralToneMapping, PCFShadowMap, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import type { GameEvent, State, Tower } from '../../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../../rules/hex.ts';
import type { Hour, Season } from '../../rules/level.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import { createActors } from './actors.ts';
import { type Chosen, createBlock } from './block.ts';
import { boundsOf, createCamera, leaveRoom, lookAt, NO_ROOM, type Room, type View } from './camera.ts';
import { buildBlock, buildLand, landMesh, withIslets } from './land.ts';
import { TOWER_LOOKS } from './looks.ts';
import { createMaterials, type Lamps } from './materials.ts';
import { createPalette } from './paints.ts';
import type { Pieces } from './pieces.ts';
import { SEA, SQRT3, surfaceAt, toHex, toWorld } from './place.ts';
import { createRig, FAR, type Rig } from './rig.ts';
import { createSky } from './sky.ts';
import { createWater } from './water.ts';

export interface Preview {
  readonly hex: Hex;
  /** The reach to show, in the rules' fixed point; 0 for none. */
  readonly range: number;
  /** What one can do there. */
  readonly as: Chosen;
}

/** `simple` is for weak devices: no shadows, and fewer dots. */
export type Quality = 'fine' | 'simple';

export interface LevelScene {
  /** Where the player looks, and what moves it. */
  readonly view: Rig;
  /** Takes hold with the next `resize`. */
  setQuality(quality: Quality): void;
  /** What the HUD takes of the picture at each side, and how large its points are; the camera heeds both. */
  resize(width: number, height: number, room?: Room, unit?: number): void;
  /** Turns the light to an hour, slowly when `now` is given. */
  setHour(hour: Hour, now?: number): void;
  show(events: readonly GameEvent[], now: number): void;
  draw(state: State, between: number, now: number, preview: Preview | undefined): void;
  /** Where a place is on the screen, from the picture's upper left corner. */
  onScreen(x: number, z: number, height: number): { readonly x: number; readonly y: number };
  /** The view is another than in the last picture, an effect is still in it, or the light is turning. */
  readonly busy: boolean;
  /** The cell under a point of the screen: a tower's by any part of it, else the ground's. */
  pick(clientX: number, clientY: number, towers: readonly Tower[]): Cell | undefined;
  /** Gives back all it made. The canvas keeps its last picture until something draws on it. */
  dispose(): void;
}

/** A page has one, for all the scenes it shows; a phone allows only a few. Throws where there is no 3D. */
export function createRenderer(): WebGLRenderer {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = NeutralToneMapping;
  return renderer;
}

/** Dots for each point of the screen. Past 2 the eye gains little and a phone's chip pays for every one. */
const MOST_DOTS: Readonly<Record<Quality, number>> = { fine: 2, simple: 1.5 };

const topOf = (tower: Tower): number => TOWER_LOOKS[tower.kind].forms[tower.level]?.top ?? 0;
const HIGHEST = Math.max(...Object.values(TOWER_LOOKS).flatMap(({ forms }) => forms.map(({ top }) => top)));

/**
 * Where one can choose a cell, one sees near shapes. They come a little later than they go, or they would flicker under
 * two fingers.
 */
const NEAR_FROM = FAR * 1.1;

/** The widest thing that is drawn about a place is the lamplight of a tower. */
const AROUND = 2.5;

export interface SceneOf {
  readonly map: GameMap;
  readonly season: Season;
  readonly pieces: Pieces;
  /** Without motion: the view is at once where it would fly to. */
  readonly calm?: boolean;
  /** Told the sky's colour whenever it changes, so the page around the canvas can take it. */
  readonly onSky: (colour: string) => void;
}

export function createScene(
  renderer: WebGLRenderer,
  { map, season, pieces, calm = false, onSky }: SceneOf,
): LevelScene {
  const scene = new Scene();
  const camera = createCamera();
  const bounds = boundsOf(map);
  const lamps: Lamps = { value: 1 };
  const palette = createPalette();
  const materials = createMaterials(palette, lamps);

  const scenery = withIslets(map);
  const land = buildLand(map, scenery, pieces).map((square) => landMesh(square, materials.ground.material));
  scene.add(...land.map(({ mesh }) => mesh));
  const water = createWater(scene, scenery, pieces, bounds);
  const actors = createActors(scene, map, pieces, materials, lamps);
  const sky = createSky(scene, bounds, lamps, (light, from, to, share) => {
    palette.paint(from, to, share, season);
    water.paint(light);
    onSky(`#${light.sky.getHexString()}`);
  });

  const block = createBlock(
    scene,
    map,
    materials.ground,
    (hex) => buildBlock(scenery, pieces, hex),
    () => sky.castAgain(),
  );

  const ray = new Raycaster();
  /** The towers whose shadows are drawn. */
  let shaded = '';

  let quality: Quality = 'fine';
  let isNear = true;

  /** Goes down the ray through a point of the screen until `meets` finds something there, or to the sea. */
  function descend<T>(
    x: number,
    y: number,
    meets: (x: number, z: number, height: number) => T | undefined,
  ): T | undefined {
    ray.setFromCamera(new Vector2((x / view.width) * 2 - 1, 1 - (y / view.height) * 2), camera);
    const { origin, direction } = ray.ray;
    for (let height = bounds.highest + HIGHEST; height >= SEA; height -= 0.05) {
      const far = (height - origin.y) / direction.y;
      const met = meets(origin.x + direction.x * far, origin.z + direction.z * far, height);
      if (met !== undefined) return met;
    }
    return undefined;
  }
  const cellAt = (x: number, z: number) => map.byKey.get(hexKey(toHex(x, z)));

  const view = createRig(bounds, {
    home: toWorld(map.keep.q, map.keep.r),
    calm,
    heightAt: (x, y) => {
      aim();
      return (
        descend(x, y, (atX, atZ, height) => {
          const cell = cellAt(atX, atZ);
          return cell && surfaceAt(map, cell) >= height ? height : undefined;
        }) ?? 0
      );
    },
  });
  /** What the camera was last put to. */
  let aimed: View | undefined;
  let drawn: View | undefined;
  function aim(): void {
    if (aimed === view.view) return;
    aimed = view.view;
    lookAt(camera, aimed, view.height - view.room.top - view.room.bottom, bounds);
  }

  return {
    view,
    setQuality(next) {
      quality = next;
      sky.setShadows(next === 'fine');
    },
    resize(width, height, room = NO_ROOM, unit = 1) {
      if (width <= 0 || height <= 0) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, MOST_DOTS[quality]));
      renderer.setSize(width, height, false);
      leaveRoom(camera, width, height, room);
      aimed = undefined;
      view.resize(width, height, room, unit);
      sky.castAgain();
    },
    setHour: sky.setHour,
    show: actors.show,
    draw(state, between, now, preview) {
      if (now > 0) sky.turn(now);
      aim();
      drawn = view.view;
      const { cell } = view.view;
      isNear = quality === 'fine' && cell >= (isNear ? FAR : NEAR_FROM) * view.unit;
      for (const square of land) square.show(isNear);
      const { x, z, across, down } = view.seen;
      sky.cover(x, z, across, down);
      block.show(preview?.hex, preview?.as ?? 'can', cell, now);
      actors.draw(state, between, now, {
        liftOf: block.liftOf,
        // What stands high is seen from farther down.
        sees: (atX, atZ) =>
          Math.abs(atX - x) < across + AROUND && atZ > z - down - AROUND && atZ < z + down + AROUND + bounds.highest,
      });
      const standing = state.towers.map(({ q, r, kind, level }) => `${q},${r} ${kind} ${level}`).join();
      if (standing !== shaded) sky.castAgain();
      shaded = standing;
      const place = preview ? toWorld(preview.hex.q, preview.hex.r) : { x: 0, z: 0 };
      materials.ground.reach.set(place.x, place.z, ((preview?.range ?? 0) / UNIT) * SQRT3);
      renderer.render(scene, camera);
    },
    get busy() {
      return drawn !== view.view || actors.busy || sky.turning || block.rising;
    },
    onScreen(x, z, height) {
      aim();
      const at = new Vector3(x, height, z).project(camera);
      return { x: ((at.x + 1) / 2) * view.width, y: ((1 - at.y) / 2) * view.height };
    },
    pick(clientX, clientY, towers) {
      aim();
      const box = renderer.domElement.getBoundingClientRect();
      // From the highest roof down to the sea: what is seen first is what is chosen, a tower or the ground.
      return descend(clientX - box.left, clientY - box.top, (x, z, height) => {
        const tower = towers.find((each) => {
          const foot = toWorld(each.q, each.r);
          const above = height - surfaceAt(map, each) - block.liftOf(each);
          return above > 0 && above <= topOf(each) && Math.hypot(x - foot.x, z - foot.z) < 0.5;
        });
        if (tower) return map.byKey.get(hexKey(tower));
        const cell = cellAt(x, z);
        return cell && surfaceAt(map, cell) + block.liftOf(cell) >= height ? cell : undefined;
      });
    },
    dispose() {
      for (const { mesh } of land) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      water.dispose();
      actors.dispose();
      block.dispose();
      sky.dispose();
      materials.dispose();
      palette.dispose();
    },
  };
}
