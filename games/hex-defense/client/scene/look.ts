// What the picture must know of a tower and of an enemy. Each has a file with its look (towers/, enemies/), and looks.ts
// lists them all: a kind without one does not compile.
import type { BufferGeometry, Color } from 'three';
import type { Paint } from './paints.ts';
import type { Pieces } from './pieces.ts';

/** A tower at one of its levels. Lengths are from the ground of its cell. */
export interface TowerForm {
  readonly stands: (pieces: Pieces) => BufferGeometry;
  /** What turns to where the tower aims, and how high its middle is. It points along z. */
  readonly turns?: {
    readonly model: (pieces: Pieces) => BufferGeometry;
    readonly at: number;
    /** It circles by itself, so many rounds in a step, and does not aim. */
    readonly spins?: number | undefined;
  };
  readonly top: number;
  /** Where its lamp hangs. */
  readonly lampAt: number;
}

export interface ShotLook {
  readonly shape: 'bolt' | 'ball';
  /** 0 for none: nothing flies, and nothing bursts. */
  readonly size: number;
  readonly colour: Color;
  /** Where it leaves the tower. */
  readonly from: number;
  /** How high it rises above the straight line on its way. */
  readonly arc: number;
  /** How wide the light around it is. */
  readonly halo: number;
  /** Of what flies off where it lands, and of the burst where it hits more than one. */
  readonly burst: Color;
  /** How many pieces fly off. */
  readonly chips: number;
}

/** A last form: one more look for its tower, and a shot of its own. */
export interface FormLook extends TowerForm {
  readonly shot: ShotLook;
}

export interface TowerLook {
  /** One for each level in content/units.ts. */
  readonly forms: readonly TowerForm[];
  readonly lamp: Color;
  /** How much more of a glow its lamp has around it than one behind a window; as much, if not given. */
  readonly glow?: number;
}

/** One that shoots. */
export interface ShooterLook extends TowerLook {
  /** What a shot does to it: what turns goes back so far, and all of it dips by this part of its height. */
  readonly kick: { readonly back: number; readonly dip: number };
  readonly shot: ShotLook;
  /** What it took from an enemy is written so, on a dark edge. */
  readonly number: Color;
  /** Its part of a chart, on a light plate and on a dark one. Who sees few colours tells all of them apart (a test). */
  readonly chart: readonly [light: string, dark: string];
}

export interface EnemyLook {
  /** Its radius on the road; the model is about 1 in radius, stands on height 0 and looks along z. */
  readonly size: number;
  /** Its model with how it walks and falls, baked by tools/bake-monsters.ts. */
  readonly file: URL;
  /** What it wears if the model does not come. */
  readonly paint: Paint;
}
