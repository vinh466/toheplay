// The picture of one level: a map of hexagons seen from above at a tilt, drawn with Three.js. It reads the state and
// never changes it; the rules do not know that it exists. It is given a renderer, which outlives it, and `dispose` gives
// back everything it made.
import { Mesh, NeutralToneMapping, PCFShadowMap, Raycaster, Scene, Vector2, WebGLRenderer } from 'three';
import type { GameEvent, State, Tower } from '../../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../../rules/hex.ts';
import type { Hour, Season } from '../../rules/level.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import { createActors } from './actors.ts';
import { boundsOf, cellWidth, createCamera, frameMap } from './camera.ts';
import { buildLand, withIslets } from './land.ts';
import { TOWER_LOOKS } from './looks.ts';
import { createMarks } from './marks.ts';
import { createMaterials, type Lamps } from './materials.ts';
import { createPalette } from './paints.ts';
import type { Pieces } from './pieces.ts';
import { groundOf, SEA, SQRT3, toHex, toWorld } from './place.ts';
import { createSky } from './sky.ts';
import { createWater } from './water.ts';

export interface Preview {
  readonly hex: Hex;
  /** The reach to show, in the rules' fixed point; 0 for none. */
  readonly range: number;
}

/** `simple` is for weak devices: no shadows, and fewer dots. */
export type Quality = 'fine' | 'simple';

export interface LevelScene {
  /** Takes hold with the next `resize`. */
  setQuality(quality: Quality): void;
  resize(width: number, height: number): void;
  /** Turns the light to an hour, slowly when `now` is given. */
  setHour(hour: Hour, now?: number): void;
  show(events: readonly GameEvent[], now: number): void;
  draw(state: State, between: number, now: number, preview: Preview | undefined): void;
  /** An effect is still on the screen, or the light is turning. */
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

/** A cell narrower than this on the screen shows far shapes: nobody sees the difference. */
const NEAR_FROM = 30;

export interface SceneOf {
  readonly map: GameMap;
  readonly season: Season;
  readonly pieces: Pieces;
  /** Told the sky's colour whenever it changes, so the page around the canvas can take it. */
  readonly onSky: (colour: string) => void;
}

export function createScene(renderer: WebGLRenderer, { map, season, pieces, onSky }: SceneOf): LevelScene {
  const scene = new Scene();
  const camera = createCamera();
  const bounds = boundsOf(map);
  const lamps: Lamps = { value: 1 };
  const palette = createPalette();
  const materials = createMaterials(palette, lamps);

  const scenery = withIslets(map);
  const land = buildLand(map, scenery, pieces).map((square) => {
    const [near, far] = [square.near, square.far].map((geometry) => {
      const mesh = new Mesh(geometry, materials.stone);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    }) as [Mesh, Mesh];
    far.visible = false;
    return { near, far };
  });
  const water = createWater(scene, scenery, pieces, bounds);
  const actors = createActors(scene, map, pieces, materials, lamps);
  const marks = createMarks(scene);
  const sky = createSky(scene, bounds, lamps, (light, from, to, share) => {
    palette.paint(from, to, share, season);
    water.paint(light);
    onSky(`#${light.sky.getHexString()}`);
  });

  const ray = new Raycaster();
  const groundAt = (hex: Hex): number => {
    const cell = map.byKey.get(hexKey(hex));
    return cell ? groundOf(cell) : SEA;
  };
  /** The towers whose shadows are drawn. */
  let shaded = '';

  let quality: Quality = 'fine';
  return {
    setQuality(next) {
      quality = next;
      sky.setShadows(next === 'fine');
    },
    resize(width, height) {
      if (width <= 0 || height <= 0) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, MOST_DOTS[quality]));
      renderer.setSize(width, height, false);
      frameMap(camera, bounds, width / height);
      const isNear = quality === 'fine' && cellWidth(camera, bounds, height) >= NEAR_FROM;
      for (const { near, far } of land) {
        near.visible = isNear;
        far.visible = !isNear;
      }
      sky.castAgain();
    },
    setHour: sky.setHour,
    show: actors.show,
    draw(state, between, now, preview) {
      if (now > 0) sky.turn(now);
      actors.draw(state, between, now);
      const standing = state.towers.map(({ q, r, kind, level }) => `${q},${r} ${kind} ${level}`).join();
      if (standing !== shaded) sky.castAgain();
      shaded = standing;
      const place = preview && { ...toWorld(preview.hex.q, preview.hex.r), ground: groundAt(preview.hex) };
      marks.show(place, ((preview?.range ?? 0) / UNIT) * SQRT3);
      renderer.render(scene, camera);
    },
    get busy() {
      return actors.busy || sky.turning;
    },
    pick(clientX, clientY, towers) {
      const box = renderer.domElement.getBoundingClientRect();
      const point = new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
      ray.setFromCamera(point, camera);
      const { origin, direction } = ray.ray;
      // From the highest roof down to the sea: what is seen first is what is chosen, a tower or the ground.
      for (let height = bounds.highest + HIGHEST; height >= SEA; height -= 0.05) {
        const far = (height - origin.y) / direction.y;
        const [x, z] = [origin.x + direction.x * far, origin.z + direction.z * far];
        const tower = towers.find((each) => {
          const foot = toWorld(each.q, each.r);
          const above = height - groundAt(each);
          return above > 0 && above <= topOf(each) && Math.hypot(x - foot.x, z - foot.z) < 0.5;
        });
        if (tower) return map.byKey.get(hexKey(tower));
        const cell = map.byKey.get(hexKey(toHex(x, z)));
        if (cell && groundOf(cell) >= height) return cell;
      }
      return undefined;
    },
    dispose() {
      for (const mesh of land.flatMap(({ near, far }) => [near, far])) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      water.dispose();
      actors.dispose();
      marks.dispose();
      sky.dispose();
      materials.dispose();
      palette.dispose();
    },
  };
}
