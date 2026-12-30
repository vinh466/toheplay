// Where it is light by night, as one picture seen from above: 256 dots each way, whatever the land. Which cells are lit
// the rules say (rules/light.ts); here they get a soft edge, and are warmest near what lights them. A script paints it,
// and only when an order changed something, so as many lamps as one likes cost no draw. Land, sea and enemies read it.
import { DataTexture, LinearFilter, MathUtils, Vector4 } from 'three';
import { LIGHT, lightOf, TOWERS } from '../../content/units.ts';
import type { State } from '../../rules/game.ts';
import { UNIT } from '../../rules/hex.ts';
import { litBy } from '../../rules/light.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Bounds } from './camera.ts';
import { SQRT3, toWorld } from './place.ts';

/** Dots of its side. */
export const DOTS = 256;
/** Lamps on the shore light the sea beside it. */
const BESIDE = 7;
/** Half of how wide the edge of the light is. In its middle runs the border of the cell. */
const SOFT = 0.22;
/** How long a change of the light takes. */
const TURN_MS = 300;
/** How warm it is at the edge of a light, of what it is beside the lamp. */
const LEAST_WARM = 0.22;

/** What a shader needs to read it. */
export interface Night {
  /** How dark it is where nothing lights: 0 by day and at dusk, 1 by night. */
  readonly dark: { value: number };
  /** Red: lit now; green: lit before the last change; blue and alpha: how warm, now and before. */
  readonly litMap: { value: DataTexture | null };
  /** Its upper left corner, and how much of it one unit of length is. */
  readonly litArea: { value: Vector4 };
  /** How far the last change has come, 0 to 1. */
  readonly litTurn: { value: number };
}
/** For a picture without a night. */
export const noNight = (): Night => ({
  ...{ dark: { value: 0 }, litMap: { value: null }, litArea: { value: new Vector4() }, litTurn: { value: 1 } },
});

export interface LightMap {
  readonly night: Night;
  /** Shows what these towers light: over a moment if `now` is given, else at once. */
  show(towers: State['towers'], now?: number): void;
  /** Goes on with a change under way. */
  turn(now: number): void;
  readonly turning: boolean;
  dispose(): void;
}

/** The mean of each dot and `reach` beside it on both sides, along rows or down columns, twice: a border gets a slope. */
function soften(from: Float32Array, to: Float32Array, step: number, across: number, reach: number): void {
  const wide = 2 * reach + 1;
  for (let line = 0; line < DOTS; line++) {
    const start = line * across;
    const at = (i: number) => from[start + MathUtils.clamp(i, 0, DOTS - 1) * step] as number;
    let sum = 0;
    for (let i = -reach; i <= reach; i++) sum += at(i);
    for (let i = 0; i < DOTS; i++) {
      to[start + i * step] = sum / wide;
      sum += at(i + reach + 1) - at(i - reach);
    }
  }
}

export function createLightMap(map: GameMap, bounds: Bounds): LightMap {
  const [left, top] = [bounds.left - BESIDE, bounds.top - BESIDE];
  const [wide, high] = [bounds.right + BESIDE - left, bounds.bottom + BESIDE - top];
  const [across, down] = [DOTS / wide, DOTS / high];
  const dots = new Uint8Array(DOTS * DOTS * 4);
  const image = new DataTexture(dots, DOTS, DOTS);
  image.minFilter = image.magFilter = LinearFilter;
  const night: Night = {
    dark: { value: 0 },
    litMap: { value: image },
    litArea: { value: new Vector4(left, top, 1 / wide, 1 / high) },
    litTurn: { value: 1 },
  };
  let [lit, other] = [new Float32Array(DOTS * DOTS), new Float32Array(DOTS * DOTS)];
  const cold = new Float32Array(DOTS * DOTS);
  let shown: State['towers'] | undefined;
  let since: number | undefined;

  /** Every dot of these cells: a hexagon is a stack of rows, widest in its middle. */
  function fill(cells: Iterable<string>): void {
    lit.fill(0);
    for (const key of cells) {
      const [q = 0, r = 0] = key.split(',').map(Number);
      const { x, z } = toWorld(q, r);
      const last = Math.min(DOTS - 1, Math.floor((z + 1 - top) * down - 0.5));
      for (let row = Math.max(0, Math.ceil((z - 1 - top) * down - 0.5)); row <= last; row++) {
        const half = Math.min(SQRT3 / 2, SQRT3 * (1 - Math.abs((row + 0.5) / down + top - z)));
        const from = Math.max(0, Math.ceil((x - half - left) * across - 0.5));
        const to = Math.min(DOTS - 1, Math.floor((x + half - left) * across - 0.5));
        if (from <= to) lit.fill(1, row * DOTS + from, row * DOTS + to + 1);
      }
    }
  }

  /** What each dot has less than all of the warmth. Where two lamps shine both count, and it is never too much. */
  function warm(x: number, z: number, reach: number): void {
    const last = Math.min(DOTS - 1, Math.floor((z + reach - top) * down));
    const [from, to] = [Math.floor((x - reach - left) * across), Math.floor((x + reach - left) * across)];
    for (let row = Math.max(0, Math.floor((z - reach - top) * down)); row <= last; row++)
      for (let i = Math.max(0, from); i <= Math.min(DOTS - 1, to); i++) {
        const away = Math.hypot((i + 0.5) / across + left - x, (row + 0.5) / down + top - z) / reach;
        if (away < 1) cold[row * DOTS + i] = (cold[row * DOTS + i] as number) * (1 - (1 - away) ** 1.6);
      }
  }

  function paint(towers: State['towers']): void {
    // What was seen until now, also in the middle of a change.
    const part = night.litTurn.value;
    for (let i = 0; i < dots.length; i += 4)
      for (const k of [0, 2])
        dots[i + k + 1] = (dots[i + k] as number) * part + (dots[i + k + 1] as number) * (1 - part);
    fill(litBy(map, towers));
    for (const [step, line, reach] of [
      [1, DOTS, Math.max(1, Math.round(SOFT * across))],
      [DOTS, 1, Math.max(1, Math.round(SOFT * down))],
    ] as const)
      for (let i = 0; i < 2; i++) {
        soften(lit, other, step, line, reach);
        [lit, other] = [other, lit];
      }
    cold.fill(1);
    // As far as the middle of its last cell, and that cell too.
    const reachOf = (light: number) => (light / UNIT) * SQRT3 + 1;
    const home = toWorld(map.keep.q, map.keep.r);
    warm(home.x, home.z, reachOf(LIGHT.keep));
    for (const { q, r, kind, level } of towers) {
      const { x, z } = toWorld(q, r);
      warm(x, z, reachOf(lightOf(TOWERS[kind][level])));
    }
    for (let i = 0; i < lit.length; i++) {
      const here = lit[i] as number;
      dots[i * 4] = Math.round(here * 255);
      dots[i * 4 + 2] = Math.round(here * (LEAST_WARM + (1 - LEAST_WARM) * (1 - (cold[i] as number))) * 255);
    }
    image.needsUpdate = true;
  }

  return {
    night,
    show(towers, now) {
      if (towers === shown) return;
      paint(towers);
      since = shown && now;
      night.litTurn.value = since === undefined ? 1 : 0;
      shown = towers;
    },
    turn(now) {
      if (since === undefined) return;
      night.litTurn.value = MathUtils.smoothstep(now - since, 0, TURN_MS);
      if (now - since >= TURN_MS) since = undefined;
    },
    get turning() {
      return since !== undefined;
    },
    dispose: () => image.dispose(),
  };
}

/** For a shader's text: declares it, and `litAt`, which tells how lit and how warm a place on the ground is. */
export const LIT_AT = `uniform sampler2D litMap;
uniform vec4 litArea;
uniform float dark;
uniform float litTurn;
vec2 litAt(vec2 spot) {
  vec4 seen = texture2D(litMap, (spot - litArea.xy) * litArea.zw);
  vec2 now = mix(seen.ga, seen.rb, litTurn);
  return vec2(smoothstep(0.25, 0.75, now.x), now.y);
}
`;
