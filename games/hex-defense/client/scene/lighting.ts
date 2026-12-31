// Where it is light by night, as one picture seen from above: 256 dots each way, whatever the land. Which cells are lit
// the rules say (rules/light.ts); here they get a soft edge, and are warmest near what lights them. A script paints it,
// and only when an order changed something, and only around that: a whole picture is long enough to be felt on a phone.
// So as many lamps as one likes cost no draw. Land, sea and enemies read it.
import { DataTexture, LinearFilter, MathUtils } from 'three';
import { LIGHT, lightOf, TOWERS } from '../../content/units.ts';
import type { State } from '../../rules/game.ts';
import { type Hex, UNIT } from '../../rules/hex.ts';
import { litBy } from '../../rules/light.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Bounds } from './camera.ts';
import type { Night } from './lightmap.ts';
import { SQRT3, toWorld } from './place.ts';

export { darken, shine } from './night.ts';

/** Dots of its side. */
export const DOTS = 256;
/** Lamps on the shore light the sea beside it. */
const BESIDE = 7;
/** Half of how wide the edge of the light is. In its middle runs the border of the cell. */
const SOFT = 0.22;
/** How long a change of the light takes. */
const TURN_MS = 300;

export interface LightMap {
  /** Shows what these towers light: over a moment if `now` is given, else at once. */
  show(towers: State['towers'], now?: number): void;
  /** Goes on with a change under way. */
  turn(now: number): void;
  readonly turning: boolean;
  dispose(): void;
}

/** A part of the picture, in dots: the first and the last of each way. */
interface Part {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
const WHOLE: Part = { left: 0, top: 0, right: DOTS - 1, bottom: DOTS - 1 };
const NOTHING: Part = { left: DOTS, top: DOTS, right: -1, bottom: -1 };
const both = (one: Part, other: Part): Part => ({
  left: Math.min(one.left, other.left),
  top: Math.min(one.top, other.top),
  right: Math.max(one.right, other.right),
  bottom: Math.max(one.bottom, other.bottom),
});

/** Something that lights, and how far: to the middle of its last cell, and that cell too. */
interface Lantern {
  readonly x: number;
  readonly z: number;
  readonly reach: number;
}
const lantern = ({ q, r }: Hex, light: number): Lantern => ({ ...toWorld(q, r), reach: (light / UNIT) * SQRT3 + 1 });

/**
 * The sum of each dot and `reach` beside it on both sides, along rows (`isAcross`) or down columns, for a part: a border
 * gets a slope. Whole numbers, so a part comes out the same as in the whole picture; only what is that near to an edge
 * of the part, and not of the picture, is wrong.
 */
function soften(from: Uint16Array, to: Uint16Array, part: Part, isAcross: boolean, reach: number): void {
  const [step, line] = isAcross ? [1, DOTS] : [DOTS, 1];
  const [first, last] = isAcross ? [part.left, part.right] : [part.top, part.bottom];
  const [head, end] = isAcross ? [part.top, part.bottom] : [part.left, part.right];
  for (let each = head; each <= end; each++) {
    const start = each * line;
    const at = (i: number) => from[start + MathUtils.clamp(i, first, last) * step] as number;
    let sum = 0;
    for (let i = first - reach; i <= first + reach; i++) sum += at(i);
    for (let i = first; i <= last; i++) {
      to[start + i * step] = sum;
      sum += at(i + reach + 1) - at(i - reach);
    }
  }
}

/** It writes what it paints into `night`. */
export function createLightMap(map: GameMap, bounds: Bounds, night: Night): LightMap {
  const [left, top] = [bounds.left - BESIDE, bounds.top - BESIDE];
  const [wide, high] = [bounds.right + BESIDE - left, bounds.bottom + BESIDE - top];
  const [across, down] = [DOTS / wide, DOTS / high];
  const dots = new Uint8Array(DOTS * DOTS * 4);
  const image = new DataTexture(dots, DOTS, DOTS);
  image.minFilter = image.magFilter = LinearFilter;
  night.litMap.value = image;
  night.litArea.value.set(left, top, 1 / wide, 1 / high);
  /** How far one softening reaches, in dots, across and down. It is done twice each way. */
  const [softX, softY] = [across, down].map((dots) => Math.max(1, Math.round(SOFT * dots))) as [number, number];
  const all = ((2 * softX + 1) * (2 * softY + 1)) ** 2;
  let [lit, other] = [new Uint16Array(DOTS * DOTS), new Uint16Array(DOTS * DOTS)];
  const cold = new Float32Array(DOTS * DOTS);
  const home = lantern(map.keep, LIGHT.keep);
  let shown: State['towers'] | undefined;
  /** What `shown` lights, by place and reach: the rules raise a tower where it stands. */
  let burning: ReadonlyMap<string, Lantern> = new Map();
  /** Where it was not always as it is now: what changed last, and what was still changing then. */
  let open = WHOLE;
  let since: number | undefined;

  /** All dots whose middle is not farther from there, and `more` beside them. */
  function around({ x, z, reach }: Lantern, within: Part, moreX = 0, moreY = 0): Part {
    return {
      left: Math.max(within.left, Math.floor((x - reach - left) * across) - moreX),
      top: Math.max(within.top, Math.floor((z - reach - top) * down) - moreY),
      right: Math.min(within.right, Math.floor((x + reach - left) * across) + moreX),
      bottom: Math.min(within.bottom, Math.floor((z + reach - top) * down) + moreY),
    };
  }

  /** Every dot of these cells: a hexagon is a stack of rows, widest in its middle. */
  function fill(cells: Iterable<string>, part: Part): void {
    for (let row = part.top; row <= part.bottom; row++)
      lit.fill(0, row * DOTS + part.left, row * DOTS + part.right + 1);
    for (const key of cells) {
      const [q = 0, r = 0] = key.split(',').map(Number);
      const { x, z } = toWorld(q, r);
      const end = Math.min(part.bottom, Math.floor((z + 1 - top) * down - 0.5));
      for (let row = Math.max(part.top, Math.ceil((z - 1 - top) * down - 0.5)); row <= end; row++) {
        const half = Math.min(SQRT3 / 2, SQRT3 * (1 - Math.abs((row + 0.5) / down + top - z)));
        const from = Math.max(part.left, Math.ceil((x - half - left) * across - 0.5));
        const to = Math.min(part.right, Math.floor((x + half - left) * across - 0.5));
        if (from <= to) lit.fill(1, row * DOTS + from, row * DOTS + to + 1);
      }
    }
  }

  /** What each dot has less than all of the warmth. Where two lamps shine both count, and it is never too much. */
  function warm(lamp: Lantern, part: Part): void {
    const near = around(lamp, part);
    for (let row = near.top; row <= near.bottom; row++) {
      const z = ((row + 0.5) / down + top - lamp.z) / lamp.reach;
      for (let i = near.left; i <= near.right; i++) {
        const x = ((i + 0.5) / across + left - lamp.x) / lamp.reach;
        const away = Math.sqrt(x * x + z * z);
        if (away < 1) cold[row * DOTS + i] = (cold[row * DOTS + i] as number) * (1 - (1 - away) ** 1.35);
      }
    }
  }

  /** By what they light, and in the order in which they stand: raised or not, one that lights no farther is the same. */
  const lanternsOf = (towers: State['towers']): ReadonlyMap<string, Lantern> =>
    new Map(
      towers.map((tower) => {
        const light = lightOf(TOWERS[tower.kind][tower.level]);
        return [`${tower.q},${tower.r},${light}`, lantern(tower, light)];
      }),
    );

  /** The part around all that is only among one of the two. */
  const changed = (one: ReadonlyMap<string, Lantern>, other: ReadonlyMap<string, Lantern>): Part =>
    [...one, ...other]
      .filter(([key]) => !(one.has(key) && other.has(key)))
      .map(([, lamp]) => around(lamp, WHOLE, 2 * softX, 2 * softY))
      .reduce(both, NOTHING);

  function paint(towers: State['towers'], part: Part): void {
    // What was seen until now, also in the middle of a change.
    const turn = night.litTurn.value;
    for (let row = open.top; row <= open.bottom; row++)
      for (let i = (row * DOTS + open.left) * 4; i <= (row * DOTS + open.right) * 4; i += 4)
        for (const k of [0, 2])
          dots[i + k + 1] = Math.round((dots[i + k] as number) * turn + (dots[i + k + 1] as number) * (1 - turn));
    open = turn < 1 ? both(open, part) : part;
    // What lies beside a part has a share in its edge.
    const more: Part = {
      left: Math.max(0, part.left - 2 * softX),
      top: Math.max(0, part.top - 2 * softY),
      right: Math.min(DOTS - 1, part.right + 2 * softX),
      bottom: Math.min(DOTS - 1, part.bottom + 2 * softY),
    };
    fill(litBy(map, towers), more);
    for (const isAcross of [true, true, false, false]) {
      soften(lit, other, more, isAcross, isAcross ? softX : softY);
      [lit, other] = [other, lit];
    }
    for (let row = part.top; row <= part.bottom; row++)
      cold.fill(1, row * DOTS + part.left, row * DOTS + part.right + 1);
    for (const lamp of [home, ...burning.values()]) warm(lamp, part);
    for (let row = part.top; row <= part.bottom; row++)
      for (let i = row * DOTS + part.left; i <= row * DOTS + part.right; i++) {
        dots[i * 4] = Math.round(((lit[i] as number) * 255) / all);
        dots[i * 4 + 2] = Math.round((1 - (cold[i] as number)) * 255);
      }
    image.needsUpdate = true;
  }

  return {
    show(towers, now) {
      if (towers === shown) return;
      const next = lanternsOf(towers);
      const [isFirst, part] = [!shown, shown ? changed(burning, next) : WHOLE];
      [shown, burning] = [towers, next];
      if (part.right < part.left) return;
      paint(towers, part);
      since = isFirst ? undefined : now;
      night.litTurn.value = since === undefined ? 1 : 0;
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
