// The monsters of every kind, for whoever draws in a browser to check or to measure. The game shows a plain shape where
// one does not come; here that would hide what is to be seen, so it fails.
import { ENEMY_LOOKS } from '../client/scene/looks.ts';
import { loadMonsters, type Monsters } from '../client/scene/monsters.ts';
import type { EnemyKind } from '../content/units.ts';

export async function everyMonster(): Promise<Monsters> {
  const kinds = Object.keys(ENEMY_LOOKS) as EnemyKind[];
  const monsters = await loadMonsters(kinds);
  const missing = kinds.filter((kind) => !monsters[kind]);
  if (missing.length > 0) throw new Error(`no model came for ${missing.join()}`);
  return monsters;
}
