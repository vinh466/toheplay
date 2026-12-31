// All levels built into the game, in the order they are played (order.json). Each is a file in levels/, read and checked
// by the same code as one from elsewhere would be. The Studio (`pnpm lab studio`) writes them; after changing one by
// hand: `pnpm --filter @toheplay/game-hex-defense seal`.
//
// Tools and tests read them here at once. On a phone they are one file of their own, which only client/later.ts asks for.
import type { Level } from '../rules/level.ts';
import { FILES } from './files.ts';
import { built, FIRST_LEVEL } from './first.ts';

export { FIRST_LEVEL };
/** The first is the very same, for who began with it before the others were here. */
export const LEVELS: readonly Level[] = [FIRST_LEVEL, ...FILES.slice(1).map(built)];
export const levelById = (id: unknown): Level | undefined => LEVELS.find((level) => level.id === id);
