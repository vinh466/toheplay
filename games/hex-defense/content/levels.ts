// The levels built into the game, in the order they are played (order.json). Each is a file in levels/, read and checked
// by the same code as one from elsewhere would be. The Studio (`pnpm lab studio`) writes them; after changing one by
// hand: `pnpm --filter @toheplay/game-hex-defense seal`.
import { type Level, readLevel } from '../rules/level.ts';
import { FILES } from './files.ts';

function built(file: { readonly id: string }): Level {
  const { level, faults } = readLevel(file);
  // Never on a player's phone: the tests read every file.
  if (!level) throw new Error(`level ${file.id}: ${JSON.stringify(faults)}`);
  return level;
}

export const LEVELS: readonly Level[] = FILES.map(built);
export const FIRST_LEVEL = LEVELS[0] as Level;
export const levelById = (id: unknown): Level | undefined => LEVELS.find((level) => level.id === id);
