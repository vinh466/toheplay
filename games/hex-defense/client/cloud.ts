// Pictures of clouds, made by a script and laid over the land by the page: so few dots that the browser makes them soft as
// it makes them large. The veil between two screens (veil.ts) and what passes over the title (living.ts) are of them.
import { el } from './ui/dom.ts';

/** A picture of a cloud is so many dots wide and high; the browser makes it as large as the glass, and soft. */
const DOTS = 144;
/** Its puffs: so many across, each kind smaller and fainter than the one before. */
type Puffs = readonly (readonly [across: number, share: number])[];
/** A cloud one sees from outside, and mist one is in: that has few shapes, and large ones. */
export const CLOUD: Puffs = [
  [6, 0.55],
  [13, 0.3],
  [27, 0.15],
];
export const MIST: Puffs = [
  [3, 0.6],
  [6, 0.32],
  [11, 0.08],
];
/** Light falls from above: a puff is bright where it is thicker than so many dots higher up. */
const LIT_DOTS = 5;

/** How thick a cloud is at each dot, and how light, from 0 to 1. */
export interface Cloud {
  readonly thick: Float32Array;
  readonly light: Float32Array;
}
/** `open`: how high a puff must be to be seen at all, so with more of it there is more sky between them. */
export function cloudOf(seed: number, puffs: Puffs, open: number): Cloud {
  const soft = (share: number) => share * share * (3 - 2 * share);
  const within = (value: number) => Math.min(1, Math.max(0, value));
  let last = seed;
  const roll = () => {
    last = (last * 48271) % 2147483647;
    return last / 2147483647;
  };
  const high = new Float32Array(DOTS * DOTS);
  for (const [across, share] of puffs) {
    const wide = across + 2;
    const rolls = Float32Array.from({ length: wide * wide }, roll);
    for (let i = 0; i < high.length; i++) {
      const [x, y] = [((i % DOTS) / DOTS) * across, (Math.floor(i / DOTS) / DOTS) * across];
      const at = Math.floor(y) * wide + Math.floor(x);
      const [right, down] = [soft(x % 1), soft(y % 1)];
      const row = (from: number) => {
        const [one, next] = [rolls[from] as number, rolls[from + 1] as number];
        return one + (next - one) * right;
      };
      high[i] = (high[i] as number) + share * (row(at) + (row(at + wide) - row(at)) * down);
    }
  }
  const thick = high.map((value, i) => {
    const [x, y] = [(i % DOTS) / DOTS, Math.floor(i / DOTS) / DOTS];
    // It ends before its picture does.
    return soft(within((value - open) * 3)) * soft(within(3.4 * Math.min(x, y, 1 - x, 1 - y)));
  });
  const light = high.map((value, i) => {
    const above = high[Math.max(i % DOTS, i - LIT_DOTS * DOTS)] as number;
    return soft(within(0.5 + (value - above) * 1.9 + (value - 0.5) * 0.7));
  });
  return { thick, light };
}

/** Its shadow on the land: so many dots to the right and down, how dark, and of what colour. */
export interface Shade {
  readonly right: number;
  readonly down: number;
  readonly share: number;
  readonly colour: Dye;
}
/** Red, green and blue, from 0 to 255. */
export type Dye = readonly [number, number, number];
export const dyeOf = (colour: string): Dye =>
  [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16)) as unknown as Dye;

export function createCloudPicture(): HTMLCanvasElement {
  const canvas = el('canvas');
  canvas.width = canvas.height = DOTS;
  return canvas;
}
export function paintCloud(canvas: HTMLCanvasElement, cloud: Cloud, [light, fold]: readonly [Dye, Dye], shade?: Shade) {
  const pen = canvas.getContext('2d');
  if (!pen) return;
  const image = pen.createImageData(DOTS, DOTS);
  for (let i = 0; i < DOTS * DOTS; i++) {
    const [share, thick] = [cloud.light[i] as number, cloud.thick[i] as number];
    // What the cloud itself leaves free of its shadow.
    const from = shade ? i - shade.down * DOTS - shade.right : 0;
    const under = shade && from >= 0 ? (cloud.thick[from] as number) * shade.share * (1 - thick) : 0;
    const all = thick + under;
    for (let k = 0; k < 3; k++) {
      const own = (fold[k] as number) + ((light[k] as number) - (fold[k] as number)) * share;
      image.data[i * 4 + k] = all > 0 ? (own * thick + (shade?.colour[k] ?? 0) * under) / all : 0;
    }
    image.data[i * 4 + 3] = all * 255;
  }
  pen.putImageData(image, 0, 0);
}
