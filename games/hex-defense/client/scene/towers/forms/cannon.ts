// The cannon's three: Dầu Lửa is a cauldron that boils over, Thần Công one great barrel, Pháo Chùm three small ones in a
// fan.
import { ball, cone, cylinder, FLAT, ring } from '../../shapes.ts';
import { box, shape, stone } from './parts.ts';

export const oil = shape({ top: 2.55, lampAt: 1.95 }, (to, pieces) => {
  const floor = stone(to, pieces, 0.66);
  const y = floor + 0.48;
  for (const angle of [Math.PI / 3, Math.PI, -Math.PI / 3])
    to.add(cylinder(0.08, 0.1, 0.4, 5), 'wood', {
      x: Math.sin(angle) * 0.4,
      y: floor + 0.16,
      z: Math.cos(angle) * 0.4,
    });
  to.add(ball(0.68, 14), 'iron', { y: y - 0.05, size: [1, 0.66, 1] });
  to.add(cylinder(0.56, 0.56, 0.12, 14), 'iron', { y: y + 0.36 });
  to.add(ring(0.58, 0.075, 18), 'gold', { y: y + 0.42, turn: [FLAT, 0, 0], glow: 'lit' });
  for (const side of [-1, 1])
    to.add(ring(0.13, 0.04, 10), 'gold', { x: side * 0.7, y: y + 0.12, turn: [0, FLAT, 0], glow: 'lit' });
  to.add(cylinder(0.51, 0.51, 0.04, 14), 'runner', { y: y + 0.42, glow: 'lantern' });
  for (const [x, z, high, wide] of [
    [0, 0, 0.78, 0.24],
    [0.24, 0.1, 0.5, 0.16],
    [-0.22, 0.14, 0.44, 0.15],
    [0.02, -0.24, 0.54, 0.16],
  ] as const)
    to.add(cone(wide, high, 6), 'gold', { x, y: y + 0.42 + high / 2, z, glow: 'lantern' });
});

export const great = shape(
  { top: 2.6, lampAt: 1.5 },
  (to, pieces) => {
    const floor = stone(to, pieces, 0.7);
    to.add(cylinder(0.5, 0.54, 0.16, 10), 'wood', { y: floor + 0.1 });
  },
  {
    at: 1.62,
    draw: (to) => {
      const lean = 0.9;
      const at = (along: number) => ({
        ...{ y: along * Math.cos(lean) + 0.06, z: along * Math.sin(lean) - 0.16 },
        turn: [lean, 0, 0] as const,
      });
      for (const side of [-1, 1]) {
        to.add(box(0.14, 0.6, 0.86), 'roofBlue', { x: side * 0.45, y: -0.06 });
        to.add(cylinder(0.14, 0.14, 0.08, 8), 'gold', { x: side * 0.54, y: 0.08, turn: [0, 0, FLAT], glow: 'lit' });
      }
      to.add(ball(0.43, 10), 'iron', at(-0.36));
      to.add(cylinder(0.33, 0.43, 1.7, 12), 'iron', at(0.45));
      to.add(cylinder(0.43, 0.42, 0.22, 12), 'iron', at(1.3));
      to.add(cylinder(0.27, 0.27, 0.03, 12), 'black', at(1.42));
      for (const along of [-0.1, 0.55, 1.1])
        to.add(cylinder(0.43, 0.45, 0.1, 12), 'gold', { ...at(along), glow: 'lit' });
      // The match at its touch hole burns.
      to.add(ball(0.1, 7), 'gold', { y: 0.42, z: -0.42, glow: 'lantern' });
    },
  },
);

export const cluster = shape(
  { top: 2.45, lampAt: 1.55 },
  (to, pieces) => {
    const floor = stone(to, pieces, 0.76);
    to.add(cylinder(0.52, 0.52, 0.14, 8), 'wood', { y: floor + 0.18 });
  },
  {
    at: 1.66,
    draw: (to) => {
      to.add(ball(0.5, 12), 'roofBlue', { size: [1.08, 0.86, 1] });
      to.add(ring(0.52, 0.06, 18), 'gold', { y: -0.12, turn: [FLAT, 0, 0], glow: 'lit' });
      to.add(ball(0.11, 7), 'gold', { y: 0.5, z: -0.1, glow: 'lantern' });
      for (const i of [-1, 0, 1]) {
        const [lean, side] = [0.86, i * 0.66];
        const along = (far: number) => ({
          x: Math.sin(side) * Math.sin(lean) * far,
          y: Math.cos(lean) * far + 0.05,
          z: Math.cos(side) * Math.sin(lean) * far,
        });
        // First it leans forward, and then to its side.
        const turn = [Math.atan2(along(1).z, along(1).y - 0.05), 0, -Math.asin(along(1).x)] as const;
        to.add(cylinder(0.19, 0.23, 1.05, 9), 'iron', { ...along(0.68), turn });
        to.add(cylinder(0.25, 0.25, 0.16, 9), 'gold', { ...along(1.14), turn, glow: 'lit' });
        to.add(cylinder(0.16, 0.16, 0.03, 9), 'black', { ...along(1.23), turn });
      }
    },
  },
);
