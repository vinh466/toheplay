// The picture of one level: a map of hexagons seen from above at a tilt, drawn with Three.js. It reads the state and
// never changes it; the rules do not know that it exists. It is given a renderer, which outlives it, and `dispose` gives
// back everything it made.
import {
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { GameEvent, State, Tower } from '../../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../../rules/hex.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import { createActors } from './actors.ts';
import { boundsOf, createCamera, frameMap } from './camera.ts';
import type { Hour } from './hours.ts';
import { buildLand, buildThings, heightOf, TOP } from './land.ts';
import { TOWER_LOOKS } from './looks.ts';
import { createMarks } from './marks.ts';
import { createMaterials, type Lamps } from './materials.ts';
import { SQRT3, toHex, toWorld } from './place.ts';
import { createSky } from './sky.ts';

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

/** `onSky` is told the sky's colour whenever it changes, so the page around the canvas can take it. */
export function createScene(renderer: WebGLRenderer, map: GameMap, onSky: (colour: string) => void): LevelScene {
  const scene = new Scene();
  const camera = createCamera();
  const bounds = boundsOf(map);
  const lamps: Lamps = { value: 1 };
  const materials = createMaterials(lamps);

  const still = [buildLand(map), buildThings(map)];
  const [land, things] = still.map((model) => new Mesh(model.geometry, materials.lit)) as [Mesh, Mesh];
  land.receiveShadow = true;
  things.castShadow = things.receiveShadow = true;
  scene.add(land, things);
  const actors = createActors(scene, map, materials, lamps);
  const marks = createMarks(scene, TOP);
  const sky = createSky(scene, bounds, lamps, (light) => {
    for (const model of still) model.paint(light);
    actors.paint(light);
    onSky(`#${light.sky.getHexString()}`);
  });

  const ray = new Raycaster();
  const plane = new Plane(new Vector3(0, 1, 0), 0);
  const spot = new Vector3();
  /** Where the ray meets the level at a height above the grass. */
  const meets = (height: number): Vector3 | null => {
    plane.constant = -(TOP + height);
    return ray.ray.intersectPlane(plane, spot);
  };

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
    },
    setHour: sky.setHour,
    show: actors.show,
    draw(state, between, now, preview) {
      if (now > 0) sky.turn(now);
      actors.draw(state, between, now);
      const cell = preview && map.byKey.get(hexKey(preview.hex));
      const place = preview && { ...toWorld(preview.hex.q, preview.hex.r), ground: cell ? heightOf(cell) : TOP };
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
      // From the highest roof down: a tower hides the cell behind it, so what is seen is what is chosen.
      for (let height = HIGHEST; height > 0; height -= 0.1) {
        const at = meets(height);
        if (!at) return undefined;
        const tower = towers.find((each) => {
          const foot = toWorld(each.q, each.r);
          return height <= topOf(each) && Math.hypot(at.x - foot.x, at.z - foot.z) < 0.5;
        });
        if (tower) return map.byKey.get(hexKey(tower));
      }
      const at = meets(0);
      return at ? map.byKey.get(hexKey(toHex(at.x, at.z))) : undefined;
    },
    dispose() {
      scene.remove(land, things);
      for (const model of still) model.geometry.dispose();
      actors.dispose();
      marks.dispose();
      sky.dispose();
      materials.dispose();
    },
  };
}
