// The frost tower's three: Bão Tuyết is a crystal with snow and shards about it, Đóng Băng one great flake, Băng Giòn ice
// that is just breaking.
import { type Builder, ball, cone, cylinder, FLAT } from '../../shapes.ts';
import { box, shape, stone } from './parts.ts';

const HIGH = 0.62;
/** A stone with two points. */
const gem = (to: Builder, y: number, wide: number, up: number, down: number) => {
  to.add(cone(wide, up, 6), 'ice', { y: y + up / 2, glow: 'frost' });
  to.add(cone(wide, down, 6), 'ice', { y: y - down / 2, turn: [2 * FLAT, 0, 0], glow: 'frost' });
};

export const storm = shape(
  { top: 2.75, lampAt: 1.85 },
  (to, pieces) => {
    const floor = stone(to, pieces, HIGH, true);
    to.add(cylinder(0.34, 0.42, 0.1, 6), 'ice', { y: floor + 0.05, glow: 'frostLit' });
    gem(to, 1.98, 0.36, 0.78, 0.76);
  },
  {
    at: 1.9,
    spins: 1 / 90,
    draw: (to) => {
      // Snow and shards by turns, on a way that winds up about the crystal and draws in.
      for (let i = 0; i < 13; i++) {
        const [angle, up] = [i * 0.92, i / 12];
        const far = 0.9 - up * 0.42;
        const spot = { x: Math.sin(angle) * far, y: -0.42 + up * 1.15, z: Math.cos(angle) * far };
        if (i % 3 !== 1) to.add(ball(0.125 - up * 0.045, 7), 'white', { ...spot, glow: 'frostLit' });
        else to.add(cone(0.08, 0.4, 4), 'ice', { ...spot, turn: [FLAT, 0, -angle - FLAT], glow: 'frost' });
      }
    },
  },
);

export const freeze = shape({ top: 2.75, lampAt: 1.85 }, (to, pieces) => {
  const floor = stone(to, pieces, HIGH, true);
  to.add(cylinder(0.1, 0.24, 0.6, 6), 'ice', { y: floor + 0.3, glow: 'frost' });
  // It leans back, so that it faces who looks down on it, and never turns: from its side it would be a stick.
  const lean = -0.55;
  const star = (x: number, up: number) => ({ x, y: 1.9 + up * Math.cos(lean), z: up * Math.sin(lean) });
  to.add(cylinder(0.26, 0.26, 0.21, 6), 'white', { ...star(0, 0), turn: [FLAT + lean, 0, 0], glow: 'frost' });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * 2 * Math.PI;
    const spot = (at: number, far: number) => star(Math.sin(at) * far, Math.cos(at) * far);
    to.add(box(0.16, 0.72, 0.17), 'ice', { ...spot(angle, 0.46), turn: [lean, 0, -angle], glow: 'frost' });
    for (const side of [-1, 1])
      to.add(box(0.115, 0.33, 0.14), 'white', {
        ...{ ...spot(angle + side * 0.27, 0.64), turn: [lean, 0, -(angle + side * 0.95)], glow: 'frostLit' },
      });
  }
});

export const brittle = shape({ top: 2.45, lampAt: 1.5 }, (to, pieces) => {
  const floor = stone(to, pieces, HIGH, true);
  to.add(cylinder(0.36, 0.42, 0.1, 6), 'ice', { y: floor + 0.05, glow: 'frostLit' });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * 2 * Math.PI;
    const [lean, far, high] = [0.92 - (i % 2) * 0.34, 0.62, 1.1 + (i % 3) * 0.18];
    const out = Math.sin(lean) * far;
    // It leans to the side it stands on.
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    const turn = [Math.atan2(z * Math.sin(lean), Math.cos(lean)), 0, -Math.asin(x * Math.sin(lean))] as const;
    const [paint, glow] = i % 2 ? (['white', 'frostLit'] as const) : (['ice', 'frost'] as const);
    to.add(cone(0.2, high, 4), paint, { x: x * out, y: floor + 0.1 + Math.cos(lean) * far, z: z * out, turn, glow });
  }
  gem(to, floor + 0.3, 0.26, 1.1, 0.2);
});
