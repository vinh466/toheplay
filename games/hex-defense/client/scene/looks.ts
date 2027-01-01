// The look of every tower and enemy. A new kind is a line in content/units.ts, a file here beside the others, and a line
// in this list.
import type { EnemyKind, LighterKind, ShooterKind } from '../../content/units.ts';
import { boulder } from './enemies/boulder.ts';
import { brute } from './enemies/brute.ts';
import { mother } from './enemies/mother.ts';
import { runner } from './enemies/runner.ts';
import { shell } from './enemies/shell.ts';
import { slime } from './enemies/slime.ts';
import { walker } from './enemies/walker.ts';
import type { EnemyLook, ShooterLook, TowerLook } from './look.ts';
import { arrow } from './towers/arrow.ts';
import { cannon } from './towers/cannon.ts';
import { frost } from './towers/frost.ts';
import { lamp } from './towers/lamp.ts';
import { poison } from './towers/poison.ts';

export const TOWER_LOOKS: Readonly<Record<ShooterKind, ShooterLook> & Record<LighterKind, TowerLook>> = {
  arrow,
  cannon,
  frost,
  poison,
  lamp,
};
export const ENEMY_LOOKS: Readonly<Record<EnemyKind, EnemyLook>> = {
  ...{ walker, runner, brute, shell },
  ...{ slime, mother, boulder },
};
