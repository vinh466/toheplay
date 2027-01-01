// The free pack's monsters, one small file for each kind of enemy (tools/bake-monsters.ts). A level loads those it has.
// One that does not come is a plain shape of its paint: missing is not broken.
import type { BufferGeometry, DataTexture } from 'three';
import type { EnemyKind } from '../../content/units.ts';
import { calledBy } from '../../rules/deeds.ts';
import type { Level } from '../../rules/level.ts';
import { LINE_IDS, LINES } from '../../rules/worth.ts';
import { ENEMY_LOOKS } from './looks.ts';

/** A part of the table of moves: its first moment and how many follow. */
export interface Clip {
  readonly from: number;
  readonly count: number;
}

/** The moment of a clip, as the table of moves counts them; `share` of 0 is its first, 1 its last. */
export const momentOf = ({ from, count }: Clip, share: number) => from + Math.min(share * count, count - 0.001);

export interface Monster {
  /** A new one each time, for whoever asks gives it back. The near shape comes first in it, then the far one. */
  shape(): BufferGeometry;
  /** How each bone lies at each moment: a row for each line of its matrix, a column for each moment. A new one too. */
  moves(): DataTexture;
  /** How many corners of triangles the near shape has. */
  readonly near: number;
  readonly walk: Clip;
  readonly fall: Clip;
  readonly fallMs: number;
  /** How far one round of its walk gets it, of its size. */
  readonly stride: number;
  /** How high it is, of its size. */
  readonly top: number;
}

/** Who comes in a level, whom they call, and whom the card of a tower counts (rules/worth.ts). */
export function enemiesOf({ waves }: Pick<Level, 'waves'>): EnemyKind[] {
  const all = waves.flatMap(({ groups }) => groups.flatMap(({ enemy }) => [enemy, calledBy(enemy)?.kind ?? enemy]));
  return [...new Set([...all, ...LINE_IDS.map((line) => LINES[line].enemy)])];
}

export type Monsters = Readonly<Partial<Record<EnemyKind, Monster>>>;

/** Never fails: who does not come is not among them, nor who has not come when `late` says so. */
export async function loadMonsters(kinds: readonly EnemyKind[], late?: AbortSignal): Promise<Monsters> {
  const each = kinds.map(async (kind) => {
    try {
      const [{ readMonster }, answer] = await Promise.all([
        import('./reader.ts'),
        fetch(ENEMY_LOOKS[kind].file, late ? { signal: late } : {}),
      ]);
      if (!answer.ok) throw new Error(`${answer.status}`);
      return [kind, await readMonster(await answer.arrayBuffer())] as const;
    } catch (error) {
      console.warn(`Hex Defense shows ${kind} as a plain shape:`, error);
      return undefined;
    }
  });
  return Object.fromEntries((await Promise.all(each)).filter((one) => one !== undefined));
}
