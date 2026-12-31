// The way a boss will go: while it comes in, red arrows run once along its road, from its gate to the keep. Read off how
// far it has walked and nothing else: so they stand still in a pause, and are the same after a save.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { UNIT } from '../../rules/hex.ts';

/**
 * A red as bright as a road is not seen on it, and by day a road is too bright for white. So red and edge stand 9 to 1 off
 * each other: whatever lies below, at whatever hour, one of the two stands off it by 3 to 1.
 */
export const WAY = new Color('#8e0a24');
export const WAY_EDGE = new Color('#fffaf5');

/** They have run through when it has come so far. */
export const LEADS = 2.5 * UNIT;
/** So many cells of them are seen at once. */
const LONG = 9;

/** Where on a road they lie, and how large each is, 0 to 1. `calm`: all of them, and they only lie there. */
export function arrowsOn(length: number, distance: number, calm: boolean): { at: number; size: number }[] {
  if (distance >= LEADS) return [];
  const last = Math.floor(length / UNIT);
  const first = (distance / LEADS) * (last + LONG);
  return Array.from({ length: Math.max(0, last - 1) }, (_, i) => {
    const behind = first - i - 1;
    // It comes quickly and goes slowly.
    const size = calm ? 1 : Math.max(0, Math.min(1, 2 * behind, 2 * (1 - behind / LONG)));
    return { at: (i + 1) * UNIT, size };
  }).filter(({ size }) => size > 0);
}

/** Half of how thick a stroke is, and how far the pale edge reaches beyond it. */
const THICK = 0.12;
export const RIM = 0.07;

/** The head of an arrow, flat on the ground, that points along z: two strokes with round ends. `rim`: so much wider. */
export function arrow(rim = 0): BufferGeometry {
  const [across, back, thick] = [0.34, 0.32, THICK + rim];
  const corners: number[] = [];
  /** Half a stroke from the tip, and the round end it has there or behind. */
  const stroke = (side: 1 | -1) => {
    const [endX, endZ] = [side * across, -back];
    const long = Math.hypot(endX, endZ);
    const round = (x: number, z: number) => {
      const at = (i: number) => [x + thick * Math.sin((i * Math.PI) / 5), 0, z + thick * Math.cos((i * Math.PI) / 5)];
      for (let i = 0; i < 10; i++) corners.push(x, 0, z, ...at(i), ...at(i + 1));
    };
    const [offX, offZ] = [(-endZ / long) * thick, (endX / long) * thick];
    const [a, b] = [
      [offX, 0, offZ],
      [-offX, 0, -offZ],
    ] as const;
    const [c, d] = [
      [endX + offX, 0, endZ + offZ],
      [endX - offX, 0, endZ - offZ],
    ] as const;
    corners.push(...a, ...c, ...b, ...b, ...c, ...d);
    round(endX, endZ);
    if (side > 0) round(0, 0);
  };
  stroke(1);
  stroke(-1);
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corners, 3));
}
