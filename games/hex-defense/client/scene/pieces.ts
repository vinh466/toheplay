// The free pack's pieces, as numbers, from the one file they are baked into (tools/bake.ts). If the file does not come,
// each has a plain shape of its colour: missing is not broken, and the game can be played.
import { CylinderGeometry } from 'three';
import type { EnemyKind } from '../../content/units.ts';
import { loadMonsters, type Monsters } from './monsters.ts';

export interface Piece {
  /** Three numbers a corner. */
  readonly places: ArrayLike<number>;
  /** Two numbers a corner: which of the pack's 32 squares, and how far down in it, 0 to 31. */
  readonly tones: ArrayLike<number>;
  /** Three corners a triangle. */
  readonly corners: ArrayLike<number>;
}

export interface Pieces {
  /** `far`: a simpler one, where there is one. */
  get(name: string, far?: boolean): Piece;
  /** They came, and are not stand-ins. */
  readonly real: boolean;
  /** The enemies whose models came. */
  readonly monsters: Monsters;
}

/** How long the land, once it is there, waits for a monster that has not come. All were asked for at the same time. */
const PATIENCE_MS = 3000;

/** Never fails: without the file there are stand-ins. `enemies`: those of the level. */
export async function loadPieces(enemies: readonly EnemyKind[]): Promise<Pieces> {
  const late = new AbortController();
  const monsters = loadMonsters(enemies, late.signal);
  const land = await loadLand();
  const wait = setTimeout(() => late.abort(new Error('too late')), PATIENCE_MS);
  try {
    return { ...land, monsters: await monsters };
  } finally {
    clearTimeout(wait);
  }
}

async function loadLand(): Promise<Pieces> {
  try {
    // Both at once. The reader is a file of its own: the game can begin with plain shapes before it is there.
    const [{ readPieces }, answer] = await Promise.all([
      import('./reader.ts'),
      fetch(new URL('./models/world.glb', import.meta.url)),
    ]);
    if (!answer.ok) throw new Error(`models: ${answer.status}`);
    return await readPieces(await answer.arrayBuffer());
  } catch (error) {
    console.warn('Hex Defense plays with plain shapes:', error);
    return standIns();
  }
}

/** Radius at the top and at the foot, where it begins and how high it is, and one of the pack's squares. */
type Plain = readonly [top: number, foot: number, from: number, height: number, square: number];
/** By the beginning of the name; the first that fits. */
const PLAIN: readonly (readonly [begins: string, shape: Plain])[] = [
  ['road', [1.15, 1.15, -1, 1, 13]],
  ['river_crossing', [1.15, 1.15, -1, 1, 13]],
  ['river', [1.15, 1.15, -1, 0.7, 5]],
  ['grass', [1.15, 1.15, -1, 1, 16]],
  ['coast', [1.15, 1.15, -1, 1, 16]],
  ['bridge', [0.7, 0.7, 0, 0.12, 5]],
  ['trees', [0, 0.8, 0, 1.3, 17]],
  ['hills', [0.3, 0.9, 0, 0.9, 17]],
  ['mountain', [0, 0.9, 0, 1.6, 14]],
  ['rock', [0.1, 0.25, 0, 0.25, 14]],
  ['castle', [0.6, 0.8, 0, 2.6, 24]],
  ['tower', [0.35, 0.45, 0, 1.7, 1]],
  ['catapult_gun', [0.2, 0.2, 0, 0.35, 0]],
  ['catapult', [0.4, 0.5, 0, 1.2, 1]],
];
const OTHER = ['', [0.05, 0.4, 0, 0.8, 24]] as const satisfies (typeof PLAIN)[number];

export function standIns(): Pieces {
  const made = new Map<string, Piece>();
  return {
    real: false,
    monsters: {},
    get(name) {
      const known = made.get(name);
      if (known) return known;
      const [, plain] = PLAIN.find(([begins]) => name.startsWith(begins)) ?? OTHER;
      const [top, foot, from, height, square] = plain;
      const shape = new CylinderGeometry(top, foot, height, 6).translate(0, from + height / 2, 0);
      const places = shape.getAttribute('position').array;
      // A slope climbs towards its first side, as the pack's do.
      const rise = name.endsWith('_low') ? 0.5 : name.endsWith('_high') ? 1 : 0;
      for (let i = 0; i < places.length; i += 3)
        if ((places[i + 1] as number) > -0.5)
          places[i + 1] = (places[i + 1] as number) + (rise * (1 + (places[i] as number))) / 2;
      const tones = Array.from({ length: (places.length / 3) * 2 }, (_, i) => (i % 2 === 0 ? square : 8));
      const piece = { places, tones, corners: shape.getIndex()?.array ?? [] };
      made.set(name, piece);
      return piece;
    },
  };
}
