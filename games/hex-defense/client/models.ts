// The best models there are so far. They come one by one over a weak network, and each level needs its own monsters: this
// keeps what came for all levels, asks for what the open one lacks, and tells when there is better than what is shown.
import type { EnemyKind } from '../content/units.ts';
import type { Level } from '../rules/level.ts';
import { enemiesOf, loadMonsters, type Monsters } from './scene/monsters.ts';
import type { Pieces } from './scene/pieces.ts';

export interface Models {
  /** What to draw with now. */
  readonly pieces: Pieces;
  /** This level is open: whoever comes in it and has no model yet is asked for. */
  need(level: Pick<Level, 'waves'>): void;
}
export interface ModelsOf {
  readonly pieces: Pieces;
  /** The first ones, if they had not come when the game had to start. */
  readonly later?: Promise<Pieces> | undefined;
  /** There is something better for the level that is open. */
  came(pieces: Pieces): void;
  readonly load?: (kinds: readonly EnemyKind[]) => Promise<Monsters>;
}

export function createModels({ pieces: first, later, came, load = loadMonsters }: ModelsOf): Models {
  let pieces = first;
  let needed: readonly EnemyKind[] = [];
  /** Asked for, and not here yet. One that did not come is asked for again when a level needs it. */
  const awaited = new Set<EnemyKind>();
  let isWaiting = later !== undefined;

  function take({ real, get, monsters }: Pieces): void {
    const isBetterLand = real && !pieces.real;
    const isBetter = isBetterLand || needed.some((kind) => monsters[kind] && !pieces.monsters[kind]);
    const all = { ...pieces.monsters, ...monsters };
    pieces = isBetterLand ? { real, get, monsters: all } : { ...pieces, monsters: all };
    if (isBetter) came(pieces);
  }

  function ask(): void {
    // What is on its way may bring them.
    if (isWaiting) return;
    const missing = needed.filter((kind) => !pieces.monsters[kind] && !awaited.has(kind));
    if (missing.length === 0) return;
    for (const kind of missing) awaited.add(kind);
    void load(missing).then((monsters) => {
      for (const kind of missing) awaited.delete(kind);
      take({ ...pieces, monsters });
    });
  }

  void later?.then((models) => {
    isWaiting = false;
    take(models);
    ask();
  });
  return {
    get pieces() {
      return pieces;
    },
    need(level) {
      needed = enemiesOf(level);
      ask();
    },
  };
}
