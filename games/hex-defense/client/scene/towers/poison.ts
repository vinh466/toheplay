// The tower that poisons: a toadstool on the stone foot of all. Here is its outline and no more, for a game that has no
// such tower; its spots, its glow and its young come with the looks of other lands (forms/poison.ts).
import { type BufferGeometry, Color, SphereGeometry } from 'three';
import { VENOM } from '../colours.ts';
import type { ShooterLook, TowerForm } from '../look.ts';
import { builder, cylinder } from '../shapes.ts';
import { FOOT, foot } from './parts.ts';

/** The upper half of a ball. */
export const dome = (radius: number): BufferGeometry =>
  new SphereGeometry(radius, 12, 5, 0, 2 * Math.PI, 0, Math.PI / 2);

const plain: TowerForm = {
  stands: () => {
    const to = builder();
    foot(to);
    to.add(cylinder(0.2, 0.3, 0.8, 8), 'stone', { y: FOOT + 0.4 });
    to.add(dome(0.66), 'gate', { y: FOOT + 0.72, size: [1, 0.8, 1] });
    return to.build();
  },
  top: 1.6,
  lampAt: 1,
};

/**
 * What falls around it: half as strong as from a lamp, and cooler. By night a lit ground means that one strikes there with
 * full force, and here it means nothing.
 */
const FAINT = new Color('#a6f096').multiplyScalar(0.5);

/** Where a dart lands: a dot would do, for what it does is seen on the one it hit. */
const QUIET = VENOM.clone().multiplyScalar(0.5);

export const poison: ShooterLook = {
  forms: [plain, plain, plain],
  lamp: FAINT,
  kick: { back: 0, dip: 0.12 },
  shot: { shape: 'ball', size: 1, colour: VENOM, from: 1.6, arc: 0.5, halo: 1.3, burst: QUIET, chips: 5 },
  number: new Color('#b4c48c'),
  chart: ['#137d41', '#8cd19e'],
};
