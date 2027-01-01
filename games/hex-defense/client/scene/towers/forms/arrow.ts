// The bow's three: Mưa Tên is a quiver too full to close, Nỏ Thần one great crossbow, Mắt Cú an owl that sees farther than
// anyone. All stand on the bow's own watchtower.
import { TorusGeometry } from 'three';
import { ball, cone, cylinder, FLAT, ring } from '../../shapes.ts';
import { FOOT } from '../parts.ts';
import { box, brim, gilded, shape, stone } from './parts.ts';

/** The highest level of the bow is this piece; without its roof it is a gallery, and that is as high. */
const [GALLERY, GALLERY_TOP] = ['tower_B', 1.72] as const;
const SIZE = 0.94;

export const rain = shape(
  { top: 2.95, lampAt: 1.4 },
  (to, pieces) => {
    gilded(to);
    const piece = pieces.get(GALLERY);
    const highOf = (corner: number) => piece.places[(piece.corners[corner] as number) * 3 + 1] as number;
    to.put(piece, {
      ...{ y: FOOT, size: SIZE },
      keep: (i) => (highOf(i * 3) + highOf(i * 3 + 1) + highOf(i * 3 + 2)) / 3 < GALLERY_TOP,
    });
    to.add(cylinder(0.56, 0.56, 0.06, 6), 'wood', { y: FOOT + 1.6 * SIZE });
    to.add(ball(0.13, 7), 'gold', { y: FOOT + 1.18 * SIZE, z: 0.56, glow: 'lantern' });
    for (const side of [-1, 1])
      to.add(box(0.14, 0.2, 0.06), 'window', {
        ...{ x: side * 0.35, y: FOOT + 0.8 * SIZE, z: 0.2, turn: [0, side * (Math.PI / 3), 0], glow: 'lit' },
      });
  },
  {
    at: FOOT + 1.72 * SIZE,
    draw: (to) => {
      const lean = 0.22;
      // The arrows part a little towards their heads.
      const at = (x: number, z: number, along: number) => ({
        x: x * (1 + along * 0.5),
        y: along * Math.cos(lean),
        z: z * (1 + along * 0.45) + along * Math.sin(lean),
        turn: [lean + z * 0.5, 0, -x * 0.55] as const,
      });
      to.add(cylinder(0.52, 0.4, 0.56, 8), 'roofBlue', at(0, 0, 0.16));
      to.add(cylinder(0.45, 0.43, 0.09, 8), 'gold', { ...at(0, 0, 0), glow: 'lit' });
      to.add(cylinder(0.55, 0.54, 0.09, 8), 'gold', { ...at(0, 0, 0.42), glow: 'lit' });
      to.add(cylinder(0.49, 0.5, 0.06, 8), 'iron', at(0, 0, 0.45));
      for (const [x, z] of [
        ...[-0.2, 0.06, 0.3].map((one) => [one, 0.29] as const),
        ...[-0.36, -0.12, 0.13, 0.37].map((one) => [one, 0.09] as const),
        ...[-0.3, -0.04, 0.22].map((one) => [one, -0.12] as const),
        ...[-0.16, 0.1].map((one) => [one, -0.32] as const),
      ]) {
        const far = 0.7 + ((x * 7 + z * 11) % 1) * 0.06;
        to.add(cylinder(0.04, 0.04, 0.56, 5), 'deck', at(x, z, far - 0.06));
        to.add(cone(0.105, 0.28, 4), 'white', at(x, z, far + 0.32));
      }
    },
  },
);

const HIGH = 1.08;
export const bolt = shape(
  { top: 2.68, lampAt: 1.95 },
  (to, pieces) => {
    const floor = stone(to, pieces, HIGH);
    to.add(cylinder(0.2, 0.3, 0.5, 6), 'wood', { y: floor + 0.25 });
    to.add(cylinder(0.3, 0.3, 0.1, 6), 'gold', { y: floor + 0.5, glow: 'lit' });
  },
  {
    at: brim(HIGH) + 0.42,
    draw: (to) => {
      to.add(box(0.24, 0.18, 1.7), 'deck', { z: 0.05 });
      to.add(box(0.3, 0.24, 0.34), 'roofBlue', { z: -0.66 });
      to.add(box(0.31, 0.06, 0.12), 'gold', { y: 0.1, z: 0.42, glow: 'lit' });
      // The bow: a wide arc of blue across the stock, gold at its ends and where it is held.
      const [wide, half] = [1, 1.02];
      const back = -0.36;
      to.add(new TorusGeometry(wide, 0.085, 6, 20, 2 * half), 'roofBlue', {
        ...{ y: 0.05, z: back, turn: [FLAT, 0, FLAT - half] as const },
      });
      to.add(box(0.36, 0.24, 0.2), 'gold', { y: 0.05, z: back + wide, glow: 'lit' });
      const [x, z] = [wide * Math.sin(half), back + wide * Math.cos(half)];
      const held = back - 0.12;
      for (const side of [-1, 1]) {
        to.add(ball(0.12, 7), 'gold', { x: side * x, y: 0.05, z, glow: 'lit' });
        to.add(cylinder(0.02, 0.02, Math.hypot(x, z - held), 4), 'white', {
          ...{ x: (side * x) / 2, y: 0.1, z: (z + held) / 2 },
          turn: [FLAT, 0, -side * Math.atan2(x, z - held)],
        });
      }
      // The bolt lies ready, and its head glows: the one light it has by night.
      to.add(cylinder(0.055, 0.055, 1.5, 6), 'petal', { y: 0.17, z: 0.3, turn: [FLAT, 0, 0] });
      to.add(cone(0.15, 0.4, 6), 'gold', { y: 0.17, z: 1.2, turn: [FLAT, 0, 0], glow: 'lantern' });
    },
  },
);

const SEAT = 1.02;
export const owl = shape(
  { top: 2.95, lampAt: 2.2 },
  (to, pieces) => {
    const floor = stone(to, pieces, SEAT);
    to.add(ring(0.44, 0.06, 18), 'gold', { y: floor + 0.3, turn: [FLAT, 0, 0], glow: 'lit' });
    to.add(cylinder(0.46, 0.4, 0.3, 8), 'wood', { y: floor + 0.15 });
  },
  {
    at: brim(SEAT) + 0.44,
    draw: (to) => {
      to.add(ball(0.54, 12), 'roofBlue', { size: [1, 0.94, 0.9] });
      to.add(ball(0.42, 10), 'petal2', { y: -0.2, z: 0.16, size: [0.86, 0.7, 0.82] });
      for (const side of [-1, 1]) {
        to.add(cone(0.18, 0.46, 5), 'roofBlue', { x: side * 0.34, y: 0.48, turn: [0, 0, -side * 0.35] });
        to.add(cylinder(0.24, 0.24, 0.08, 12), 'petal2', { x: side * 0.23, y: 0.08, z: 0.43, turn: [FLAT, 0, 0] });
        to.add(cylinder(0.16, 0.16, 0.08, 12), 'gold', {
          ...{ x: side * 0.23, y: 0.08, z: 0.47, turn: [FLAT, 0, 0], glow: 'lantern' },
        });
        to.add(ball(0.075, 6), 'black', { x: side * 0.23, y: 0.08, z: 0.52 });
      }
      to.add(cone(0.08, 0.2, 4), 'gold', { y: -0.1, z: 0.54, turn: [2.4, 0, 0] });
    },
  },
);
