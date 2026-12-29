// The look of every tower and enemy. A new kind is a line in content/units.ts, a file here beside the others, and a line
// in this list.
import type { EnemyKind, TowerKind } from '../../content/units.ts';
import { brute } from './enemies/brute.ts';
import { runner } from './enemies/runner.ts';
import { shell } from './enemies/shell.ts';
import { walker } from './enemies/walker.ts';
import type { EnemyLook, TowerLook } from './look.ts';
import { arrow } from './towers/arrow.ts';
import { cannon } from './towers/cannon.ts';
import { frost } from './towers/frost.ts';

export const TOWER_LOOKS: Readonly<Record<TowerKind, TowerLook>> = { arrow, cannon, frost };
export const ENEMY_LOOKS: Readonly<Record<EnemyKind, EnemyLook>> = { walker, runner, brute, shell };
