// The toadstools of the tower that poisons: a round cap of soft plum, so that the green that glows on it is seen on any
// grass, and by night beside ground that is lit. With each level it is higher and wider, and one more stands at its foot;
// the highest drips.
import type { TowerForm } from '../../look.ts';
import { type Builder, ball, builder, cylinder, FLAT, ring } from '../../shapes.ts';
import { FOOT, foot, studs } from '../parts.ts';
import { dome } from '../poison.ts';

/** How flat a cap is. */
const FLATTENED = 0.78;

interface Stool {
  readonly x?: number;
  readonly z?: number;
  /** From the foot to the rim of its cap. */
  readonly high: number;
  readonly wide: number;
  /** Where its spots are: which way from the middle, and how far down its side, 0 to 1; and how large. */
  readonly spots: readonly (readonly [turn: number, down: number, size: number])[];
}

function stool(to: Builder, { x = 0, z = 0, high, wide, spots }: Stool): void {
  const rim = FOOT + high;
  to.add(cylinder(wide * 0.3, wide * 0.44, high + 0.06, 8), 'stone', { x, y: FOOT + high / 2, z });
  // Its light falls on the stalk from below the cap.
  to.add(cylinder(wide * 0.9, wide * 0.34, wide * 0.2, 12), 'stone', { x, y: rim - wide * 0.04, z, glow: 'venomLit' });
  to.add(dome(wide), 'gate', { x, y: rim, z, size: [1, FLATTENED, 1], glow: 'plum' });
  to.add(ring(wide * 0.965, wide * 0.07, 14), 'gate', { x, y: rim + wide * 0.03, z, turn: [FLAT, 0, 0], glow: 'plum' });
  for (const [turn, down, size] of spots) {
    const [out, up] = [Math.sin(down * FLAT), Math.cos(down * FLAT)];
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    to.add(ball(1, 10), 'blade', {
      ...{ x: x + sin * out * wide, y: rim + up * wide * FLATTENED, z: z + cos * out * wide },
      // Flat on the cap.
      ...{ turn: [cos * down * FLAT, 0, -sin * down * FLAT], size: [size, size * 0.42, size], glow: 'venom' },
    });
  }
}

const SPOTS = [
  [0.25, 0.3, 0.17],
  [1.55, 0.5, 0.13],
  [2.9, 0.42, 0.15],
  [4.3, 0.46, 0.14],
  [5.5, 0.62, 0.12],
  [0.75, 0.74, 0.11],
] as const;
/** The young at its foot, the first at the second level. */
const YOUNG: readonly Stool[] = [
  { x: 0.44, z: 0.3, high: 0.3, wide: 0.23, spots: [[0.5, 0.35, 0.08]] },
  { x: -0.46, z: 0.24, high: 0.22, wide: 0.19, spots: [[-0.3, 0.35, 0.07]] },
];
const SIZES = [
  { high: 0.66, wide: 0.54 },
  { high: 0.84, wide: 0.6 },
  { high: 1.0, wide: 0.68 },
] as const;

function stands(level: number) {
  const { high, wide } = SIZES[level] as (typeof SIZES)[number];
  const to = builder();
  foot(to);
  stool(to, { high, wide, spots: SPOTS.map(([turn, down, size]) => [turn, down, size * (wide / 0.6)] as const) });
  for (const one of YOUNG.slice(0, level)) stool(to, one);
  // What gathers at the rim, before it falls.
  for (const turn of level > 1 ? [-0.5, 0.35, 1.5, 4.5] : []) {
    const [x, z] = [Math.sin(turn) * wide * 0.96, Math.cos(turn) * wide * 0.96];
    to.add(ball(0.06, 7), 'blade', { x, y: FOOT + high - 0.07, z, size: [1, 1.6, 1], glow: 'venom' });
  }
  studs(to, level);
  return to.build();
}

const form = ({ high, wide }: (typeof SIZES)[number], level: number): TowerForm => ({
  stands: () => stands(level),
  top: FOOT + high + wide * FLATTENED,
  lampAt: FOOT + high - 0.1,
});
export const poison = SIZES.map(form);
