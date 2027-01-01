// The damage over an enemy, as a number that rises and fades. All of them are one draw: a square for each, whose digits
// come from one small picture. The graphics card moves them, so this file works only when somebody is struck. It comes
// after the first picture (counting.ts), and is not there at all for who does not want it.
import {
  BufferAttribute,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  ShaderMaterial,
  Vector2,
  type Vector3Like,
} from 'three';
import type { GameEvent } from '../../rules/game.ts';
import { type Hex, UNIT } from '../../rules/hex.ts';
import type { GameMap } from '../../rules/map.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from './looks.ts';
import { surfaceAt, toWorld } from './place.ts';
import type { LevelScene, Overlay } from './scene.ts';

export type Hit = Extract<GameEvent, { type: 'hit' }>;
/** Every blow; those on one enemy added up for a moment; or only the blow that fells. */
export type Counted = 'each' | 'sum' | 'falls';

export interface Numbers extends Overlay {
  /** What a step did on this land. `onScreen` tells where that is: what is out of sight takes nobody's place. */
  hear(events: readonly GameEvent[], how: Counted, map: GameMap, onScreen: LevelScene['onScreen']): void;
  dispose(): void;
}

/** The most in one picture; past it the first to come is gone. */
export const MOST_NUMBERS = 96;
/** Blows on one enemy that come this soon after the first are one number. */
export const ADDS_UP_MS = 450;
/** Less than this waits for the next blow: a crowd in frost would be covered with ones and twos. */
export const LEAST = 4;
/** How long one is seen at least, and after the last blow in it. One that tells of a fall stays longer. */
const [NUMBER_MS, READ_MS, FALL_MS] = [750, 450, 950];
const FADE_MS = 250;
/** In the HUD's points a second, all at one pace: so the next one of the same enemy never runs into the last. */
const RISES = 34;
/** How far above the ground it begins, for a size of 1, and above the bar with the enemy's health. */
const [HIGH, ABOVE] = [2, 0.8];

/** What it is written on, so that it reads on snow and by night (4.5 to 1, test/numbers.test.ts). */
export const EDGE = new Color('#241340');
/** Armour took more than half of it, or it fell in the dark. */
export const DULL = new Color('#c9cedb');
/** Ice made it more. */
export const COLD = new Color('#d9c2ff');

/** In the HUD's points: a small blow, how much a tenfold one is larger, and the most. */
const SIZE = { least: 14, tenfold: 3, most: 24 } as const;
const FALL_TIMES = 1.25;
const DULL_TIMES = 0.82;
/** The digits of Nunito are all as wide as this part of their height. */
const WIDE = 0.6;
/** How high they are, with their edge, in the same parts: two numbers nearer than that would be one. */
const TALL = 0.9;
/** So often a number looks for a free place, one above the other. */
const LANES = 5;
/** What stands around a digit in its picture, in parts of its height. */
const PAD = 0.16;
const [CELL, DIGITS, MOST_DIGITS] = [64, 10, 5];

/** How large a number is written. */
export const sizeOf = (sum: number, { isFall, isDull }: { isFall: boolean; isDull: boolean }): number =>
  Math.min(
    SIZE.most,
    (SIZE.least + SIZE.tenfold * Math.log10(Math.max(1, sum / 8))) * (isFall ? FALL_TIMES : isDull ? DULL_TIMES : 1),
  );

/** The ten digits side by side, red within a dark edge. */
function sheetOf(family: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  const wide = Math.ceil(CELL * (WIDE + 2 * PAD));
  canvas.width = wide * DIGITS;
  canvas.height = Math.ceil(CELL * (1 + 2 * PAD));
  const pen = canvas.getContext('2d');
  if (pen) {
    pen.font = `800 ${CELL}px "${family}", system-ui, sans-serif`;
    pen.textAlign = 'center';
    pen.lineJoin = 'round';
    const each = (draw: (digit: string, x: number, y: number) => void) => {
      // Digits reach from the line they stand on to seven tenths of their height.
      for (let i = 0; i < DIGITS; i++) draw(String(i), (i + 0.5) * wide, CELL * (0.5 + PAD + 0.355));
    };
    pen.lineWidth = CELL * 0.2;
    pen.shadowColor = '#000';
    pen.shadowBlur = CELL * 0.07;
    each((digit, x, y) => pen.strokeText(digit, x, y));
    pen.shadowBlur = 0;
    pen.fillStyle = '#f00';
    each((digit, x, y) => pen.fillText(digit, x, y));
  }
  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = texture.magFilter = LinearFilter;
  return texture;
}

const VERTEX = `
attribute vec4 place, look;
attribute vec4 ink;
uniform float now, calm, unit;
uniform vec2 glass;
varying vec2 vAt;
varying vec2 vSum;
varying vec3 vInk;
varying float vShown;
void main() {
  float age = now - place.w;
  // It grows into its place and floats up at one pace: nothing jumps, nothing shakes.
  float come = 1.0 - clamp(age / 0.13, 0.0, 1.0);
  float size = look.z * unit * mix(1.0 - 0.35 * come * come, 1.0, calm);
  float wide = look.y * ${WIDE} + ${2 * PAD};
  vec4 at = projectionMatrix * viewMatrix * vec4(place.xyz, 1.0);
  vec2 off = vec2(position.x * wide, position.y * ${1 + 2 * PAD}) * size;
  off.y += unit * (ink.w + mix(${RISES}.0 * age, 0.0, calm));
  at.xy += off / glass * 2.0 * at.w;
  vAt = vec2((position.x + 0.5) * wide - ${PAD}, position.y + 0.5);
  vSum = look.xy;
  vInk = ink.rgb;
  vShown = smoothstep(0.0, 0.07, age + calm) * (1.0 - smoothstep(look.w - ${FADE_MS / 1000}, look.w, age));
  gl_Position = age < 0.0 || age >= look.w ? vec4(2.0, 2.0, 2.0, 1.0) : at;
}`;

const FRAGMENT = `
uniform sampler2D sheet;
uniform vec3 edge;
varying vec2 vAt;
varying vec2 vSum;
varying vec3 vInk;
varying float vShown;
/** What the digit at this place of the number has here: how much of it is ink, and how much there is at all. */
vec2 digit(float i) {
  if (i < 0.0 || i >= vSum.y) return vec2(0.0);
  float rest = floor(vSum.x + 0.5);
  for (float k = i + 1.0; k < vSum.y; k += 1.0) rest = floor(rest / 10.0 + 0.001);
  float which = rest - 10.0 * floor(rest / 10.0 + 0.001);
  float x = (vAt.x - i * ${WIDE} + ${PAD}) / ${WIDE + 2 * PAD};
  if (x < 0.0 || x > 1.0) return vec2(0.0);
  return texture2D(sheet, vec2((which + x) / ${DIGITS}.0, vAt.y)).ra;
}
void main() {
  float i = floor(vAt.x / ${WIDE});
  vec2 here = digit(i);
  // The edge of a neighbour reaches into it.
  vec2 beside = digit(fract(vAt.x / ${WIDE}) < 0.5 ? i - 1.0 : i + 1.0);
  float ink = max(here.x * here.y, beside.x * beside.y);
  float any = max(here.y, beside.y);
  gl_FragColor = vec4(mix(edge, vInk, any > 0.0 ? ink / any : 0.0), any * vShown);
}`;

/** What one enemy lost within a moment. */
interface One {
  readonly id: number;
  since: number;
  sum: number;
  /** The hardest blow in it gives it its colour. */
  hardest: number;
  colour: Color;
  isCold: boolean;
  /** Armour took more than half of every blow, or the dark its part. */
  isDull: boolean;
  /** All of it is the work of poison, which goes on each second in each of a crowd: it is told, and calls for nobody. */
  isFaint: boolean;
  /** Once it is written. */
  shown?: Shown;
}

/** Where a number stands. */
interface Shown {
  /** Its place among all. */
  readonly slot: number;
  readonly born: number;
  until: number;
  /** On the glass, when it came. */
  readonly x: number;
  readonly y: number;
  /** How far above that it began, and how high and how wide it is. */
  readonly lift: number;
  size: number;
  digits: number;
}

export interface NumbersOf {
  /** The typeface, which the page has. */
  readonly family: string;
  /** Nothing moves: a number comes, stays where it is and goes. */
  readonly calm: boolean;
  readonly clock?: () => number;
}

export function createNumbers({ family, calm, clock = () => performance.now() }: NumbersOf): Numbers {
  const part = (size: number) => new InstancedBufferAttribute(new Float32Array(MOST_NUMBERS * size), size);
  const [place, look, ink] = [part(4), part(4), part(4)];
  const corners = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('position', new BufferAttribute(corners, 3));
  for (const [name, each] of Object.entries({ place, look, ink })) geometry.setAttribute(name, each);
  geometry.instanceCount = 0;
  const glass = new Vector2(1, 1);
  const uniforms = {
    ...{ now: { value: 0 }, calm: { value: calm ? 1 : 0 }, unit: { value: 1 }, glass: { value: glass } },
    ...{ sheet: { value: sheetOf(family) }, edge: { value: asWritten(EDGE) } },
  };
  const material = new ShaderMaterial({
    ...{ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms },
    ...{ transparent: true, depthTest: false, depthWrite: false },
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // Over all that glows.
  mesh.renderOrder = 9;

  /** Times are counted from here: the graphics card knows no large numbers. */
  const began = clock();
  /** The number that blows on an enemy still go to, by its id. */
  const open = new Map<number, One>();
  const ring: (One | undefined)[] = [];
  let next = 0;
  /** Until when there is something to see. */
  let until = Number.NEGATIVE_INFINITY;
  /** Its first picture is asked for while nothing happens: the shader is made then, and not at the first blow. */
  let isNew = true;
  /** One is in the last picture. When it is over another picture follows, or it would stay there: nothing else may move. */
  let isShown = false;

  /** How far up there is room at this point of the glass: two numbers side by side would read as one. */
  function liftAt(x: number, y: number, size: number, digits: number, now: number): number {
    const unit = uniforms.unit.value;
    const isTaken = (lift: number) =>
      ring.some((other) => {
        if (!other?.shown || other.shown.until <= now) return false;
        const { shown } = other;
        const risen = calm ? 0 : ((now - shown.born) / 1000) * RISES;
        return (
          Math.abs(x - shown.x) < ((size * (digits + 0.7) + shown.size * (shown.digits + 0.7)) / 2) * WIDE * unit &&
          Math.abs(y - lift * unit - (shown.y - (shown.lift + risen) * unit)) < ((size + shown.size) / 2) * TALL * unit
        );
      });
    let lift = 0;
    for (let i = 1; i < LANES && isTaken(lift); i++) lift = i * size * TALL;
    return lift;
  }

  /** Writes it anew, in its place or in a free one. Whoever had that before is over, or gives way. */
  function write(one: One, isFall: boolean, now: number, at: Vector3Like, point: { x: number; y: number }): void {
    const { isCold, isDull, isFaint, colour } = one;
    const number = Math.min(10 ** MOST_DIGITS - 1, one.sum);
    const digits = String(number).length;
    const size = sizeOf(number, { isFall, isDull: isDull || isFaint });
    if (!one.shown) {
      const slot = next;
      next = (next + 1) % MOST_NUMBERS;
      const old = ring[slot];
      if (old && open.get(old.id) === old) open.delete(old.id);
      ring[slot] = undefined;
      const lift = liftAt(point.x, point.y, size, digits, now);
      one.shown = { slot, born: now, until: 0, x: point.x, y: point.y, lift, size, digits };
      ring[slot] = one;
      // It stays where the first blow fell: a number that ran after its enemy could not be read.
      place.setXYZW(slot, at.x, at.y, at.z, (now - began) / 1000);
    }
    const { shown } = one;
    shown.until = Math.max(shown.born + NUMBER_MS, now + (isFall ? FALL_MS : READ_MS));
    [shown.size, shown.digits] = [size, digits];
    look.setXYZW(shown.slot, number, digits, size, (shown.until - shown.born) / 1000);
    const { r, g, b } = asWritten(isCold ? COLD : isDull && !isFall ? DULL : colour);
    ink.setXYZW(shown.slot, r, g, b, shown.lift);
    for (const each of [place, look, ink]) each.needsUpdate = true;
    geometry.instanceCount = Math.max(geometry.instanceCount, shown.slot + 1);
    until = Math.max(until, shown.until);
  }

  /** The number this blow goes to. `sum` waits until there is something to write. */
  function openFor(id: number, how: Counted, colour: Color, now: number): One {
    const known = open.get(id);
    const isMore = known && how !== 'each' && (now - known.since < ADDS_UP_MS || (how === 'sum' && !known.shown));
    if (isMore) return known;
    const one = { id, since: now, sum: 0, hardest: 0, colour, isCold: false, isDull: true, isFaint: true };
    open.set(id, one);
    return one;
  }

  return {
    mesh,
    get busy() {
      return isNew || isShown || clock() < until;
    },
    hear(events, how, map, onScreen) {
      const now = clock();
      for (const event of events) {
        if (event.type !== 'hit') continue;
        const { id, kind, enemy, at, took, added, isBlunted, isDark, isFall, isPoison } = event;
        const cell: Hex = { q: at.q / UNIT, r: at.r / UNIT };
        const y = surfaceAt(map, cell) + ENEMY_LOOKS[enemy].size * HIGH + ABOVE;
        const { x, z } = toWorld(cell.q, cell.r);
        const point = onScreen(x, z, y);
        if (point.x < 0 || point.x > glass.x || point.y < 0 || point.y > glass.y) continue;
        const one = openFor(id, how, TOWER_LOOKS[kind].number, now);
        one.sum += took;
        if (took > one.hardest) [one.hardest, one.colour] = [took, TOWER_LOOKS[kind].number];
        one.isCold ||= added > 0;
        one.isDull &&= isBlunted || isDark;
        one.isFaint &&= isPoison === true;
        if (how === 'sum' && !one.shown && one.sum >= LEAST) one.since = now;
        const isWritten = isFall || how === 'each' || (how === 'sum' && one.sum >= LEAST);
        if (isWritten) write(one, isFall, now, { x, y, z }, point);
        if (isFall) open.delete(id);
      }
    },
    draw(width, height, unit) {
      uniforms.now.value = (clock() - began) / 1000;
      glass.set(width, height);
      uniforms.unit.value = unit;
      isShown = clock() < until;
      mesh.visible = isNew || isShown;
      isNew = false;
    },
    clear() {
      open.clear();
      ring.length = next = geometry.instanceCount = 0;
      until = Number.NEGATIVE_INFINITY;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      uniforms.sheet.value.dispose();
    },
  };
}

/** As the page writes it: this shader does not turn colours to light and back. */
const asWritten = (colour: Color): Color => colour.clone().convertLinearToSRGB();
