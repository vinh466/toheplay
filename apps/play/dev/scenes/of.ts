// What this repository knows of a game's scenes beside the saves themselves (packet dev-form, V9): `<game>.ts` in this
// folder. The game's own folder `scenes/` holds saves and no code, and the game knows nothing of either.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export interface Scenes {
  /** Each scene the repository keeps, by its name: makes its save. */
  readonly MOMENTS: Readonly<Record<string, () => unknown>>;
  /** Why the game would not go on from this save. */
  readonly whyNot: (save: unknown) => string | undefined;
}

const fileOf = (game: string): string => join(import.meta.dirname, `${game}.ts`);

export const isKnown = (game: string): boolean => /^[a-z0-9-]+$/.test(game) && existsSync(fileOf(game));

/** Loads the game's own rules with it, so a process that stays must not call this: it would go on with old ones. */
export async function scenesOf(game: string): Promise<Scenes> {
  if (!isKnown(game)) throw new Error(`nothing makes scenes for "${game}": there is no ${fileOf(game)}`);
  return (await import(fileOf(game))) as Scenes;
}
