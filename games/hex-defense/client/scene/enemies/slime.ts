// The little slime: its mother over again, with one eye and knobs, but small. It wears armour and a walker does not, so
// it must not look like one; and whoever has it has her, so it needs no file of its own.
import type { EnemyLook } from '../look.ts';
import { mother } from './mother.ts';

export const slime: EnemyLook = { ...mother, size: 0.24 };
