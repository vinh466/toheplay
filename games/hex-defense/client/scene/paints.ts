// Every colour of the picture, in one small image: a column for each paint, light at the top and darker below. A corner of
// a shape knows only its column and how far down; the hour and the season change the image, never a shape. So a land of
// any size turns from day to night by writing 4,096 dots.
import { Color, DataTexture, LinearFilter, SRGBColorSpace } from 'three';
import type { Hour, Season } from '../../rules/level.ts';

export const COLUMNS = 128;
export const ROWS = 32;

/** Our own paints: by day, at dusk, at night. */
const OWN = {
  earth: ['#6b4a52', '#51344f', '#2a2740'],
  road: ['#d9b8a6', '#dba491', '#8a7aa2'],
  stone: ['#f0e6e6', '#f3dcd2', '#a3abcc'],
  stoneDark: ['#b9aec4', '#b592ae', '#646c94'],
  wood: ['#75485a', '#63394f', '#4a3a4f'],
  roof: ['#c23a5e', '#bb3059', '#a03a5e'],
  roofBlue: ['#3d5bd0', '#4d55cc', '#4356b8'],
  petal: ['#ffd9e2', '#ffc2b4', '#a9a3d6'],
  iron: ['#333a5e', '#362d55', '#2a2f4a'],
  gold: ['#ffc04a', '#ffc04a', '#ffc565'],
  ice: ['#5fd0f5', '#74d6fa', '#7fdcf5'],
  gate: ['#574a80', '#5a4378', '#4a3f6b'],
  portal: ['#a06cf0', '#a765f0', '#8a4df0'],
  walker: ['#7a4fd6', '#7446d6', '#6b45c4'],
  runner: ['#f5812e', '#ff8a2e', '#e0702a'],
  brute: ['#bf2553', '#c4224e', '#b0214f'],
  shell: ['#54789a', '#5c6f9c', '#4c6a86'],
  white: ['#ffffff', '#ffffff', '#ffffff'],
  black: ['#151a2c', '#151a2c', '#151a2c'],
  deck: ['#b57d5c', '#a5664f', '#5f4a5e'],
  rail: ['#7c4f4c', '#6b3f48', '#473650'],
  cliff: ['#5f4555', '#5c3f55', '#332c48'],
  blade: ['#3f9a63', '#5b8a3c', '#24506a'],
  petal2: ['#fff1b8', '#ffd9a0', '#b6b0dc'],
  window: ['#5a5580', '#ffb65a', '#ffb04a'],
  mother: ['#a457e8', '#a955ea', '#9450d8'],
  boulder: ['#8f8698', '#8d8399', '#6d7296'],
  boulderLight: ['#d8d0d6', '#d9cdd6', '#a3a8c4'],
} as const;
export type Paint = keyof typeof OWN;

type Two = readonly [light: string, dark: string];
/**
 * The 32 squares of the free pack's picture in our colours, by day; and four greens for its grass and three for its
 * leaves, so that neighbours differ a little.
 */
const PACK: Readonly<Record<number, Two>> = {
  0: ['#2a3050', '#181c34'],
  1: ['#fbf1ec', '#cdbccb'],
  2: ['#d9d2e0', '#8a82a4'],
  3: ['#5d5b7c', '#38375c'],
  4: ['#413f60', '#24223f'],
  5: ['#a56c55', '#633e4a'],
  6: ['#8d5a4e', '#573848'],
  7: ['#f59a45', '#ab4e38'],
  8: ['#9bdcf2', '#4c7bcb'],
  9: ['#38a5e2', '#26307c'],
  10: ['#94665c', '#5b3e50'],
  11: ['#ffd473', '#cc8747'],
  12: ['#97c66b', '#4f8c52'],
  13: ['#ecd0a4', '#bd8e66'],
  14: ['#b6a6a4', '#6f5d69'],
  15: ['#76645f', '#493d4a'],
  16: ['#7cbd70', '#64495a'],
  17: ['#3f9a72', '#1d5f58'],
  18: ['#bdb9cd', '#67658a'],
  19: ['#dcbba4', '#a77e7a'],
  20: ['#f1d8ac', '#b98d76'],
  21: ['#f1d8ac', '#b98d76'],
  22: ['#f0695e', '#a8364e'],
  23: ['#f2857a', '#b84a52'],
  24: ['#5a80f0', '#2d3c9c'],
  25: ['#ea5470', '#932b58'],
  26: ['#f0955a', '#b04b3f'],
  27: ['#44c78e', '#1f7068'],
  28: ['#ffb858', '#e2562c'],
  29: ['#e4d6c4', '#a5907a'],
  30: ['#c0b0a0', '#6b5a50'],
  31: ['#9c8a7c', '#463a36'],
  32: ['#7cbd6f', '#64495a'],
  33: ['#70b169', '#5e4557'],
  34: ['#89c874', '#694e5e'],
  35: ['#67a868', '#594254'],
  36: ['#3f9a72', '#1c5c57'],
  37: ['#4caa76', '#226a60'],
  38: ['#358a6c', '#1a5553'],
};
const GRASS = { square: 16, first: 32, count: 4 } as const;
const LEAVES = { square: 17, first: 36, count: 3 } as const;
const OWN_FIRST = 40;

/** What another season dresses otherwise. */
const SEASONS: Readonly<Record<Season, Readonly<Record<number, Two>>>> = {
  green: {},
  autumn: {
    16: ['#b3a45c', '#5c4152'],
    32: ['#b3a45c', '#57404f'],
    33: ['#a89a56', '#523d4c'],
    34: ['#c0ac62', '#5c4452'],
    35: ['#9d9355', '#4e3a4a'],
    17: ['#e58b3d', '#8c3a34'],
    36: ['#e58b3d', '#8c3a34'],
    37: ['#efb046', '#a3552f'],
    38: ['#d35f3c', '#7c2f36'],
  },
  snow: {
    16: ['#eef3fb', '#77729c'],
    32: ['#eef3fb', '#77729c'],
    33: ['#e3eaf6', '#6f6a94'],
    34: ['#f6f9fd', '#7d78a2'],
    35: ['#dae3f1', '#68638d'],
    17: ['#dfeaf2', '#3f7f7c'],
    36: ['#dfeaf2', '#3f7f7c'],
    37: ['#eaf2f7', '#4b8c86'],
    38: ['#cfdfe9', '#367270'],
    19: ['#a67f66', '#6b5264'],
    20: ['#e6e2ea', '#a69cb8'],
    10: ['#8d7f98', '#5b4d6c'],
    11: ['#f3ead0', '#c2ab8e'],
    26: ['#e9eef6', '#a8504a'],
    24: ['#dfe8fa', '#3547a4'],
  },
};

/** From a colour by day to the same at another hour: three rows of what to take of red, green and blue, and of none. */
const GRADES: Readonly<Record<Hour, readonly number[]>> = {
  day: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  // Fitted to our own paints, which were chosen by hand for each hour.
  dusk: [1, 0.06, -0.01, 0.004, 0.06, 0.84, -0.01, 0.006, -0.02, -0.04, 0.9, 0.03],
  night: [0.62, -0.255, -0.074, 0.047, 0.097, 0.257, 0.058, -0.001, 0.096, -0.049, 0.648, 0.004],
};
/** White shows the light's own colour, and the lights are coloured: what snow covers gives a part of it back. */
const SNOW: Readonly<Record<Hour, readonly [number, number, number]>> = {
  day: [1, 1, 1],
  dusk: [0.8, 0.98, 0.95],
  night: [1.2, 1.08, 0.62],
};
const PLACE: Readonly<Record<Hour, 0 | 1 | 2>> = { day: 0, dusk: 1, night: 2 };

const names = Object.keys(OWN) as Paint[];
export const columnOf = (paint: Paint): number => OWN_FIRST + names.indexOf(paint);
/** The columns of the pack's roads, and of all that is ground: grass, sand and roads. */
export const ROAD = 19;
export const isGround = (column: number): boolean =>
  [GRASS.square, ROAD, 20, 21, columnOf('deck')].includes(column) ||
  (column >= GRASS.first && column < GRASS.first + GRASS.count);
/** The column of one of the pack's squares on one cell; `roll`, 0 to 1, says which green. */
export function packColumn(square: number, roll: number): number {
  for (const { square: one, first, count } of [GRASS, LEAVES])
    if (square === one) return first + Math.floor(roll * count);
  return square;
}

function graded(out: Color, colour: string, hour: Hour, [red, green, blue]: readonly [number, number, number]): Color {
  const { r, g, b } = out.set(colour);
  const grade = GRADES[hour];
  const row = (i: number) =>
    Math.min(
      1,
      Math.max(0, (grade[i] ?? 0) * r + (grade[i + 1] ?? 0) * g + (grade[i + 2] ?? 0) * b + (grade[i + 3] ?? 0)),
    );
  return out.setRGB(row(0) * red, row(4) * green, row(8) * blue);
}

export interface Palette {
  readonly image: DataTexture;
  /** The same by day, whatever the hour: what lamplight brings back by night. */
  readonly byDay: DataTexture;
  /** Paints the image for a moment between two hours. */
  paint(from: Hour, to: Hour, share: number, season: Season): void;
  dispose(): void;
}

function createImage() {
  const dots = new Uint8Array(COLUMNS * ROWS * 4).fill(255);
  const image = new DataTexture(dots, COLUMNS, ROWS);
  image.colorSpace = SRGBColorSpace;
  image.minFilter = image.magFilter = LinearFilter;
  const [top, low, other, dot] = [new Color(), new Color(), new Color(), new Color()];
  const write = (column: number) => {
    for (let row = 0; row < ROWS; row++) {
      dot.lerpColors(top, low, row / (ROWS - 1)).convertLinearToSRGB();
      dots.set([dot.r * 255, dot.g * 255, dot.b * 255], (row * COLUMNS + column) * 4);
    }
  };
  return {
    image,
    paint(from: Hour, to: Hour, share: number, season: Season) {
      for (const [column, usual] of Object.entries(PACK)) {
        const dressed = SEASONS[season][Number(column)];
        const [light, dark] = dressed ?? usual;
        const [before, after] = dressed && season === 'snow' ? [SNOW[from], SNOW[to]] : [SNOW.day, SNOW.day];
        graded(top, light, from, before).lerp(graded(other, light, to, after), share);
        graded(low, dark, from, before).lerp(graded(other, dark, to, after), share);
        write(Number(column));
      }
      for (const [i, name] of names.entries()) {
        top.set(OWN[name][PLACE[from]]).lerp(other.set(OWN[name][PLACE[to]]), share);
        low.copy(top).multiplyScalar(0.86);
        write(OWN_FIRST + i);
      }
      image.needsUpdate = true;
    },
  };
}

export function createPalette(): Palette {
  const [now, day] = [createImage(), createImage()];
  let dressed: Season | undefined;
  return {
    image: now.image,
    byDay: day.image,
    paint(from, to, share, season) {
      now.paint(from, to, share, season);
      if (season !== dressed) day.paint('day', 'day', 0, season);
      dressed = season;
    },
    dispose() {
      now.image.dispose();
      day.image.dispose();
    },
  };
}
