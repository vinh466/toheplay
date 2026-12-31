// The games of this checkout, by their manifests: `games/<folder>/game.json`. Read anew each time, so a game that was
// just begun is there.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type GameManifest, manifestSchema } from '@toheplay/contract';

export interface SourceGame {
  readonly folder: string;
  readonly manifest: GameManifest;
}

/** The manifests' files, those that do not parse too. */
export const manifestFiles = (gamesDir: string): string[] =>
  readdirSync(gamesDir)
    .sort()
    .map((name) => join(gamesDir, name, 'game.json'))
    .filter((file) => existsSync(file));

/** A manifest that does not parse leaves its game out: the hub's build says what is wrong with it. */
export function sourceGames(gamesDir: string): SourceGame[] {
  return manifestFiles(gamesDir).flatMap((file) => {
    try {
      const manifest = manifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
      return [{ folder: join(file, '..'), manifest }];
    } catch {
      return [];
    }
  });
}

/** As the API wants them (`TOHE_KNOWN_GAMES`): each id with what a save may weigh. */
export const knownGames = (games: readonly SourceGame[]): string =>
  games.map(({ manifest: { id, budgets } }) => `${id}:${budgets.saveBytes}`).join(',');
