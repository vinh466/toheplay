// The light of the hour: sun, sky and lamps, and how one hour becomes the next.
import { Color, DirectionalLight, HemisphereLight, MathUtils, type Scene, Vector3 } from 'three';
import type { Hour } from '../../rules/level.ts';
import { type Bounds, TILT } from './camera.ts';
import { blend, freshLight, LIGHTS, type Light } from './hours.ts';
import type { Lamps } from './materials.ts';

/** How long an hour takes to become the next one. */
const HOUR_MS = 1600;
/** Where the sun stands, whatever the hour; and the axes of the picture of its shadows. */
const FROM = new Vector3(-15, 17, 1);
const TOWARDS = FROM.clone().normalize();
const ACROSS = new Vector3(0, 1, 0).cross(TOWARDS).normalize();
const UP = TOWARDS.clone().cross(ACROSS);
/** The picture of the shadows takes in so much more than what is seen, each way, so that a small move needs no other. */
const ROOM = 1.35;
/** With so many times what is seen in it, it is too coarse. */
const COARSE = 2.2;
/** Trees and towers stand so much higher than the ground. */
const TALL = 2.2;
/** The share of a turn between two paintings. */
const HOUR_STEP = 1 / 30;

export interface Sky {
  /** Turns the light to an hour, slowly when `now` is given. */
  setHour(hour: Hour, now?: number): void;
  /** Goes on with a turn under way. */
  turn(now: number): void;
  /** Any light at all, for who turns the day of its own will (living.ts); without one that of its hour again. */
  wear(own?: Light): void;
  readonly turning: boolean;
  /** Whether things throw shadows. */
  setShadows(on: boolean): void;
  /** What is seen now: a place on the ground, and how far across and down from it. The rest has no shadows. */
  cover(x: number, z: number, across: number, down: number): void;
  /** What stands has changed, or the graphics card has forgotten: the next picture draws the shadows again. */
  castAgain(): void;
  dispose(): void;
}

/** Told of every change, with the hours it is between and the share of the way, unless it is a light of no hour. */
export type OnLight = (light: Light, turn?: { readonly from: Hour; readonly to: Hour; readonly share: number }) => void;

/** A part of the picture of the shadows, along its two axes. */
interface Part {
  readonly left: number;
  readonly right: number;
  readonly low: number;
  readonly high: number;
}

/** `dots`: how fine the picture of the shadows is, each way. */
export function createSky(
  scene: Scene,
  bounds: Bounds,
  lamps: Lamps,
  onLight: OnLight,
  dots = bounds.reach > 20 ? 2048 : 1024,
): Sky {
  const { middle, reach } = bounds;
  const fill = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(dots);
  sun.shadow.normalBias = 0.03;
  // Kept from picture to picture: what throws one stands still.
  sun.shadow.autoUpdate = false;
  Object.assign(sun.shadow.camera, { near: 1, far: 2 * reach + 40 });
  const away = FROM.clone().setLength(reach + 20);

  /** All that is seen of a piece of ground, and of what stands on it. */
  function partOf(x: number, z: number, across: number, down: number): Part {
    const top = bounds.highest + TALL;
    const corners = [x - across, x + across].flatMap((atX) =>
      // What stands high is seen farther up the screen than its foot.
      [z - down, z + down + top / Math.tan(TILT)].flatMap((atZ) => [-0.5, top].map((y) => new Vector3(atX, y, atZ))),
    );
    const [ways, ups] = [corners.map((corner) => corner.dot(ACROSS)), corners.map((corner) => corner.dot(UP))];
    return { left: Math.min(...ways), right: Math.max(...ways), low: Math.min(...ups), high: Math.max(...ups) };
  }
  const land = partOf(middle.x, middle.z, (bounds.right - bounds.left) / 2, (bounds.bottom - bounds.top) / 2);
  const within = (part: Part, all: Part): Part => ({
    left: MathUtils.clamp(part.left, all.left, all.right),
    right: MathUtils.clamp(part.right, all.left, all.right),
    low: MathUtils.clamp(part.low, all.low, all.high),
    high: MathUtils.clamp(part.high, all.low, all.high),
  });
  /** What has shadows now. */
  let shaded: Part | undefined;
  function shade(part: Part): void {
    shaded = part;
    const [wide, tall] = [part.right - part.left, part.high - part.low];
    // Its middle goes by whole dots of its picture, or the edges of shadows would tremble while one moves.
    const { x: dotsAcross, y: dotsUp } = sun.shadow.mapSize;
    const by = (value: number, dot: number) => Math.round(value / dot) * dot;
    sun.target.position
      .set(0, 0, 0)
      .addScaledVector(ACROSS, by((part.left + part.right) / 2, wide / dotsAcross))
      .addScaledVector(UP, by((part.low + part.high) / 2, tall / dotsUp))
      .addScaledVector(TOWARDS, middle.dot(TOWARDS));
    sun.position.copy(sun.target.position).add(away);
    Object.assign(sun.shadow.camera, { left: -wide / 2, right: wide / 2, top: tall / 2, bottom: -tall / 2 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.needsUpdate = true;
  }
  scene.add(fill, sun, sun.target);
  const sky = new Color();
  scene.background = sky;

  const current = freshLight();
  let turning: { from: Hour; to: Hour; since: number; painted: number } | undefined;
  let hour: Hour | undefined;
  function put(next: Light, turn?: Parameters<OnLight>[1]): void {
    sky.copy(next.sky);
    fill.color.copy(next.above);
    fill.groundColor.copy(next.below);
    fill.intensity = next.fillPower;
    sun.color.copy(next.sun);
    sun.intensity = next.sunPower;
    lamps.value = next.lamps;
    onLight(next, turn);
  }
  function light(from: Hour, to: Hour, share: number): void {
    blend(current, LIGHTS[from], LIGHTS[to], share);
    put(current, { from, to, share });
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
    wear(own) {
      turning = undefined;
      if (own) put(own);
      else if (hour) light(hour, hour, 1);
    },
    get turning() {
      return turning !== undefined;
    },
    setShadows(on) {
      sun.castShadow = on;
      sun.shadow.needsUpdate = true;
    },
    cover(x, z, across, down) {
      const seen = within(partOf(x, z, across, down), land);
      const [wide, tall] = [seen.right - seen.left, seen.high - seen.low];
      if (shaded) {
        const { left, right, low, high } = shaded;
        const isIn = seen.left >= left && seen.right <= right && seen.low >= low && seen.high <= high;
        if (isIn && right - left <= wide * COARSE && high - low <= tall * COARSE) return;
      }
      const [more, above] = [(wide * (ROOM - 1)) / 2, (tall * (ROOM - 1)) / 2];
      const roomy = {
        left: seen.left - more,
        right: seen.right + more,
        low: seen.low - above,
        high: seen.high + above,
      };
      shade(within(roomy, land));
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
