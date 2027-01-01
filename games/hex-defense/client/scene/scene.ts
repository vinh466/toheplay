// The picture of one level: a map of hexagons seen from above at a tilt, drawn with Three.js. It reads the state and
// never changes it; the rules do not know that it exists. It is given a renderer, which outlives it, and `dispose` gives
// back everything it made.
import {
  NeutralToneMapping,
  type Object3D,
  PCFShadowMap,
  type PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Film } from '../../rules/film.ts';
import type { Command, GameEvent, State, Tower } from '../../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../../rules/hex.ts';
import type { Hour, Season } from '../../rules/level.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import { createActors } from './actors.ts';
import { type Chosen, createBlock, LIFT } from './block.ts';
import { boundsOf, createCamera, leaveRoom, lookAt, NO_ROOM, type Room, seenAt, type View } from './camera.ts';
import { type Drawn, HIGHEST, lookOf, seekForms } from './formed.ts';
import { createGhost, type Ghost } from './ghost.ts';
import { type Ground, layGroundOf } from './ground.ts';
import { buildBlock, landMesh } from './land.ts';
import { createLight, type Light } from './lightmap.ts';
import { createMaterials, type Lamps } from './materials.ts';
import { createPalette, type Palette } from './paints.ts';
import type { Pieces } from './pieces.ts';
import { type Block, SEA, SQRT3, surfaceAt, toHex, toWorld } from './place.ts';
import { createRig, FAR, type Rig } from './rig.ts';
import { createSky, type Sky } from './sky.ts';
import { atOnce } from './steps.ts';
import { createWater, layShore } from './water.ts';

export interface Preview {
  readonly hex: Hex;
  /** The reach to show, in the rules' fixed point; 0 for none. */
  readonly range: number;
  /** The reach with what one looks at, where that is another. */
  readonly wider?: number | undefined;
  /** The same two for one that lights: which cells would be lit. */
  readonly lights?: number | undefined;
  readonly lightsWider?: number | undefined;
  /** What would stand there. */
  readonly ghost?: Ghost | undefined;
  /** What it would do there. */
  readonly film?: Film | undefined;
  /** What one can do there. */
  readonly as: Chosen;
}

/** Drawn over the land and made apart from it: it comes later, may go again, and outlives the scene. */
export interface Overlay {
  readonly mesh: Object3D;
  /** It needs another picture. */
  readonly busy: boolean;
  /** Told the glass and its points before each picture. */
  draw(width: number, height: number, unit: number): void;
  clear(): void;
}

/** `simple` is for weak devices: no shadows, fewer dots, and fewer pieces that fly. */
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
  /** Asks for what shows where it is light by night, unless it is here. Without it a night is the same all over. */
  loadLight(): Promise<void>;
  /**
   * Asks for the looks of the last forms, for a land that opens them, unless they are here. Without them a form looks like
   * the highest level. Whether they came with this.
   */
  loadForms(): Promise<boolean>;
  show(events: readonly GameEvent[], now: number): void;
  /** An order was taken: what it built grows. */
  answer(order: Command, now: number): void;
  /** Another game begins: nothing of the last one is still falling. */
  clear(): void;
  /** Lays this over the land, in place of what lay there. */
  lay(over: Overlay | undefined): void;
  draw(state: State, between: number, now: number, preview: Preview | undefined): void;
  /** Where a block of the land is on the screen when it is chosen, once the view is where it goes to. */
  blockAt(hex: Hex, forms: readonly Ghost[]): Block;
  /**
   * Makes room for what stands around a block: `ask` is told where it would be, and answers how far it should move. The
   * view glides there. Without a block it comes back to the land.
   */
  arrange(hex?: Hex, forms?: readonly Ghost[], ask?: (block: Block) => { x: number; y: number }): void;
  /** Where a place is on the screen, from the picture's upper left corner. */
  onScreen(x: number, z: number, height: number): { readonly x: number; readonly y: number };
  /** The view is another than in the last picture, an effect is still in it, or the light is turning. */
  readonly busy: boolean;
  /** The cell under a point of the screen: a tower's by any part of it, else the ground's. */
  pick(clientX: number, clientY: number, towers: readonly Tower[]): Cell | undefined;
  /** What it is made of, for who has its shaders made before it is seen, and who turns the day on the title. */
  readonly parts: Parts;
  /** Gives back all it made. The canvas keeps its last picture until something draws on it. */
  dispose(): void;
}

export interface Parts {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly palette: Palette;
  readonly sky: Sky;
  readonly light: Light;
  /** By night these light the land, in place of the towers that stand. */
  lit?: State['towers'] | undefined;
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

const topOf = (tower: Drawn): number => lookOf(tower)?.top ?? 0;
/** The keep's highest roof, as high as `topOf` tells it of a tower. */
const ROOF = 3;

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
  /** The land itself, if it was made before with the same pieces. */
  readonly ground?: Ground | undefined;
  /** Without motion: the view is at once where it would fly to. */
  readonly calm?: boolean;
  /** The roads that are shown as those the next enemies come by. */
  readonly leads?: (state: State) => readonly number[];
  /** Told the sky's colour whenever it changes, so the page around the canvas can take it. */
  readonly onSky: (colour: string) => void;
}

export function createScene(
  renderer: WebGLRenderer,
  { map, season, pieces, ground, calm = false, leads, onSky }: SceneOf,
): LevelScene {
  const scene = new Scene();
  const camera = createCamera();
  const bounds = boundsOf(map);
  const lamps: Lamps = { value: 1 };
  const palette = createPalette();
  const light = createLight(map, bounds, ({ darken, shine }) => {
    materials.showNight(darken);
    water.showNight(shine);
  });
  const materials = createMaterials(palette, lamps, light.night);

  const { scenery, squares, shore } = ground ?? atOnce(layGroundOf(map, pieces));
  const land = squares.map((square) => landMesh(square, materials.ground.material));
  scene.add(...land.map(({ mesh }) => mesh));
  const water = createWater(scene, layShore(shore), light.night);
  const actors = createActors(scene, map, pieces, materials, lamps, calm, light.night);
  const sky = createSky(scene, bounds, lamps, (hour, turn) => {
    if (turn) palette.paint(turn.from, turn.to, turn.share, season);
    light.night.dark.value = hour.dark;
    water.paint(hour);
    onSky(`#${hour.sky.getHexString()}`);
  });

  const block = createBlock(
    scene,
    map,
    materials.ground,
    (hex) => buildBlock(scenery, pieces, hex),
    () => sky.castAgain(),
  );

  const ghost = createGhost(scene, pieces, materials.pale);

  /** Its middle, its ends and half its width, with the highest of the towers that stand there or may, or the keep. */
  function blockIn(hex: Hex, forms: readonly Ghost[], where: (place: Vector3) => { x: number; y: number }): Block {
    const { x, z } = toWorld(hex.q, hex.r);
    const top = surfaceAt(map, hex) + LIFT;
    const tall = hexKey(hex) === hexKey(map.keep) ? ROOF : Math.max(0, ...forms.map(topOf));
    const { x: middle, y: high } = where(new Vector3(x, top + tall, z));
    return {
      x: middle,
      // The far corner of the block itself is higher than a low tower.
      top: Math.min(high, where(new Vector3(x, top, z - 1)).y),
      low: where(new Vector3(x, top - LIFT, z + 1)).y,
      half: where(new Vector3(x + SQRT3 / 2, top, z)).x - middle,
    };
  }
  const scout = createCamera();

  const ray = new Raycaster();
  /** The towers whose shadows are drawn. */
  let shaded = '';

  let quality: Quality = 'fine';
  let isNear = true;
  let over: Overlay | undefined;
  let isGone = false;
  /** Those of the last forms are here. */
  let hasLooks = false;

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

  const parts: Parts = { scene, camera, palette, sky, light };
  return {
    view,
    parts,
    setQuality(next) {
      quality = next;
      sky.setShadows(next === 'fine');
      actors.setSimple(next === 'simple');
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
    loadLight: light.load,
    async loadForms() {
      const file = await seekForms();
      if (!file || isGone || hasLooks) return false;
      hasLooks = true;
      actors.learn(file);
      shaded = '';
      return true;
    },
    show: actors.show,
    answer: actors.answer,
    clear() {
      actors.clear();
      over?.clear();
    },
    lay(next) {
      if (over) scene.remove(over.mesh);
      over = next;
      if (next) scene.add(next.mesh);
    },
    draw(state, between, now, preview) {
      if (now > 0) sky.turn(now);
      // By day nothing reads it, and nothing is painted.
      if (light.night.dark.value > 0) light.show(parts.lit ?? state.towers, calm || now === 0 ? undefined : now);
      if (now > 0) light.turn(now);
      aim();
      drawn = view.view;
      const { cell } = view.view;
      isNear = quality === 'fine' && cell >= (isNear ? FAR : NEAR_FROM) * view.unit;
      for (const square of land) square.show(isNear);
      const { x, z, across, down } = view.seen;
      sky.cover(x, z, across, down);
      block.show(preview?.hex, preview?.as ?? 'can', cell, now);
      const place = preview ? toWorld(preview.hex.q, preview.hex.r) : { x: 0, z: 0 };
      const foot = preview ? surfaceAt(map, preview.hex) + block.liftOf(preview.hex) : 0;
      // One that is just being raised is not hidden behind what it may be next.
      const next = preview && !actors.isLow(preview.hex, now) ? preview.ghost : undefined;
      ghost.show(next, place.x, foot, place.z);
      actors.draw(state, between, now, {
        isNear,
        leads: leads?.(state),
        liftOf: block.liftOf,
        film: next && preview?.film,
        head: ghost.head,
        without: next && preview?.hex,
        // What stands high is seen from farther down.
        sees: (atX, atZ) =>
          Math.abs(atX - x) < across + AROUND && atZ > z - down - AROUND && atZ < z + down + AROUND + bounds.highest,
      });
      // Once more when they have grown.
      const standing = `${actors.isGrowing} ${state.towers.map(({ q, r, kind, level, form }) => `${q},${r} ${kind} ${level} ${form}`)}`;
      if (standing !== shaded) sky.castAgain();
      shaded = standing;
      materials.ground.wider.value = ((preview?.wider ?? 0) / UNIT) * SQRT3;
      materials.ground.reach.set(place.x, place.z, ((preview?.range ?? 0) / UNIT) * SQRT3);
      const squares = [preview?.lights ?? 0, preview?.lightsWider ?? 0].map((far) => (far / UNIT) ** 2);
      materials.ground.lights.set(preview?.hex.q ?? 0, preview?.hex.r ?? 0, squares[0] ?? 0, squares[1] ?? 0);
      over?.draw(view.width, view.height, view.unit);
      renderer.render(scene, camera);
    },
    get busy() {
      return (
        drawn !== view.view || actors.busy || sky.turning || light.turning || block.rising || (over?.busy ?? false)
      );
    },
    blockAt(hex, forms) {
      const { goal, width, height, room } = view;
      scout.aspect = (width - room.left - room.right) / (height - room.top - room.bottom);
      lookAt(scout, goal, height - room.top - room.bottom, bounds);
      return blockIn(hex, forms, (place) => seenAt(scout, place, width, height, room));
    },
    arrange(hex, forms = [], ask) {
      view.arrange(hex && ask && ((where) => ask(blockIn(hex, forms, where))));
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
      isGone = true;
      for (const { mesh } of land) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      water.dispose();
      actors.dispose();
      block.dispose();
      ghost.dispose();
      sky.dispose();
      materials.dispose();
      light.dispose();
      palette.dispose();
    },
  };
}
