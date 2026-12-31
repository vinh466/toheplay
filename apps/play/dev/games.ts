// The games of this checkout with their manifests: which folders are games is said in one place for all
// (scripts/games.ts). Read anew each time, so a game that was just begun is there.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type GameManifest, manifestSchema } from '@toheplay/contract';
import { gameFolders, knownGames as listed } from '../../../scripts/games.ts';

export interface SourceGame {
  readonly folder: string;
  readonly manifest: GameManifest;
}

/** The manifests' files, those that do not parse too. */
export const manifestFiles = (root: string): string[] =>
  gameFolders(root).map((folder) => join(root, 'games', folder, 'game.json'));

/** A manifest that does not parse leaves its game out: the hub's build says what is wrong with it. */
export function sourceGames(root: string): SourceGame[] {
  return manifestFiles(root).flatMap((file) => {
    try {
      const manifest = manifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
      return [{ folder: join(file, '..'), manifest }];
    } catch {
      return [];
    }
  });
}

/** As the API wants them (`TOHE_KNOWN_GAMES`). */
export const knownGames = (games: readonly SourceGame[]): string =>
  listed(games.map(({ manifest: { id, budgets } }) => ({ id, saveBytes: budgets.saveBytes })));
