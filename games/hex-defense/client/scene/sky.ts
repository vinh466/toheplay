// The light of the hour: sun, sky and lamps, and how one hour becomes the next.
import { Color, DirectionalLight, HemisphereLight, MathUtils, type Scene } from 'three';
import type { Hour } from '../../rules/level.ts';
import type { Bounds } from './camera.ts';
import { blend, freshLight, LIGHTS, type Light } from './hours.ts';
import type { Lamps } from './materials.ts';

/** How long an hour takes to become the next one. */
const HOUR_MS = 1600;
/** The share of a turn between two paintings. */
const HOUR_STEP = 1 / 30;

export interface Sky {
  /** Turns the light to an hour, slowly when `now` is given. */
  setHour(hour: Hour, now?: number): void;
  /** Goes on with a turn under way. */
  turn(now: number): void;
  readonly turning: boolean;
  /** Whether things throw shadows. */
  setShadows(on: boolean): void;
  /** What stands has changed, or the graphics card has forgotten: the next picture draws the shadows again. */
  castAgain(): void;
  dispose(): void;
}

/** Told of every change, with the share of the way from one hour to the other. */
export type OnLight = (light: Light, from: Hour, to: Hour, share: number) => void;

export function createSky(scene: Scene, { middle, reach }: Bounds, lamps: Lamps, onLight: OnLight): Sky {
  const fill = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.position
    .set(-15, 17, 1)
    .setLength(reach + 20)
    .add(middle);
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(reach > 20 ? 2048 : 1024);
  sun.shadow.normalBias = 0.03;
  // Kept from picture to picture: what throws one stands still.
  sun.shadow.autoUpdate = false;
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 1,
    far: 2 * reach + 40,
  });
  scene.add(fill, sun, sun.target);
  const sky = new Color();
  scene.background = sky;

  const current = freshLight();
  let turning: { from: Hour; to: Hour; since: number; painted: number } | undefined;
  let hour: Hour | undefined;
  function light(from: Hour, to: Hour, share: number): void {
    blend(current, LIGHTS[from], LIGHTS[to], share);
    sky.copy(current.sky);
    fill.color.copy(current.above);
    fill.groundColor.copy(current.below);
    fill.intensity = current.fillPower;
    sun.color.copy(current.sun);
    sun.intensity = current.sunPower;
    lamps.value = current.lamps;
    onLight(current, from, to, share);
  }

  return {
    setHour(next, now) {
      // Without a time it is at once, even in the middle of a turn to the same hour.
      if (next === hour && (now !== undefined || !turning)) return;
      turning = hour && now !== undefined ? { from: hour, to: next, since: now, painted: 0 } : undefined;
      hour = next;
      if (!turning) light(next, next, 1);
    },
    turn(now) {
      if (!turning) return;
      const share = MathUtils.clamp((now - turning.since) / HOUR_MS, 0, 1);
      // Every paint is written again, so not on every frame.
      if (share === 1 || share - turning.painted >= HOUR_STEP) {
        turning.painted = share;
        light(turning.from, turning.to, MathUtils.smoothstep(share, 0, 1));
      }
      if (share === 1) turning = undefined;
    },
    get turning() {
      return turning !== undefined;
    },
    setShadows(on) {
      sun.castShadow = on;
      sun.shadow.needsUpdate = true;
    },
    castAgain() {
      sun.shadow.needsUpdate = true;
    },
    dispose() {
      scene.remove(fill, sun, sun.target);
      fill.dispose();
      // Its shadow too.
      sun.dispose();
    },
  };
}
