// The look of the nine last forms, in a file that only a land asks for that opens them (formed.ts). Each is a head of its
// own on the stone its tower had, so one tells them apart by their outline, in grey and from afar.
import { Color } from 'three';
import type { FormId } from '../../content/forms.ts';
import { ICE } from './colours.ts';
import type { FormLook, ShotLook, TowerForm } from './look.ts';
import { bolt, owl, rain } from './towers/forms/arrow.ts';
import { cluster, great, oil } from './towers/forms/cannon.ts';
import { brittle, freeze, storm } from './towers/forms/frost.ts';
import { poison } from './towers/forms/poison.ts';
import { BLAST } from './towers/parts.ts';

export { createWorkings } from './workings.ts';

const STRAW = new Color('#ffe2a0');
const STONE = new Color('#2a2f4a');
const EMBER = new Color('#ff8b3d');
const SNOW = new Color('#dff5ff');

const DART = { shape: 'bolt', size: 1, colour: STRAW, from: 2.2, arc: 0, halo: 0.9, burst: BLAST, chips: 2 } as const;
const SHELL = {
  shape: 'ball',
  size: 1.5,
  colour: STONE,
  from: 1.7,
  arc: 1.1,
  halo: 1.3,
  burst: BLAST,
  chips: 9,
} as const;
const FLAKE = { shape: 'ball', size: 1.1, colour: ICE, from: 1.9, arc: 0, halo: 1.3, burst: ICE, chips: 5 } as const;
const SHOTS: Readonly<Record<FormId, ShotLook>> = {
  rain: { ...DART, from: 2.4, arc: 0.35, halo: 0.6 },
  bolt: { ...DART, size: 1.9, from: 2.3, halo: 1.6, chips: 4 },
  owl: { ...DART, size: 1.35, colour: SNOW, halo: 1.3, chips: 6 },
  oil: { ...SHELL, size: 1.4, colour: EMBER, from: 1.9, halo: 2, burst: EMBER, chips: 11 },
  great: { ...SHELL, size: 2.3, arc: 1.4, halo: 1.8, chips: 16 },
  cluster: { ...SHELL, size: 1.1, halo: 0.9, chips: 5 },
  // It has no shot: snow drifts about it instead (workings.ts).
  storm: { ...FLAKE, size: 0, halo: 0, burst: SNOW, chips: 0 },
  freeze: { ...FLAKE, size: 1.5, halo: 1.7, chips: 9 },
  brittle: { ...FLAKE, colour: SNOW, from: 1.6, chips: 8 },
};

const SHAPES = { ...{ rain, bolt, owl }, ...{ oil, great, cluster }, ...{ storm, freeze, brittle } };
export const FORM_LOOKS = Object.fromEntries(
  Object.entries(SHAPES).map(([id, shape]) => [id, { ...shape, shot: SHOTS[id as FormId] }]),
) as Readonly<Record<FormId, FormLook>>;

/** All looks of this file by the names that formed.ts asks for. */
export const LATE: Readonly<Record<string, TowerForm | undefined>> = {
  ...FORM_LOOKS,
  ...Object.fromEntries(poison.map((form, level) => [`poison-${level}`, form])),
};
