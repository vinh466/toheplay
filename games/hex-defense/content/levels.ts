// The levels built into the game, in the order they are played. Each is a file in levels/, read and checked by the same
// code as one from elsewhere would be. After changing a file: `pnpm --filter @toheplay/game-hex-defense seal`.
import { type Level, readLevel } from '../rules/level.ts';
import first from './levels/first.json' with { type: 'json' };
import fork from './levels/nga-ba.json' with { type: 'json' };

function built(file: { readonly id: string }): Level {
  const { level, faults } = readLevel(file);
  // Never on a player's phone: the tests read every file.
  if (!level) throw new Error(`level ${file.id}: ${JSON.stringify(faults)}`);
  return level;
}

export const FIRST_LEVEL: Level = built(first);
export const LEVELS: readonly Level[] = [FIRST_LEVEL, built(fork)];
export const levelById = (id: unknown): Level | undefined => LEVELS.find((level) => level.id === id);
