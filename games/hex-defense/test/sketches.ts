// Every sketch there is, with the cells that came of it: those of the game's levels, and the sixteen lands of the trial
// for one player (test/sketches/), which have no waves yet and are where the next levels begin.
import { readdirSync, readFileSync } from 'node:fs';

export interface SketchFile {
  readonly name: string;
  readonly draft: Readonly<Record<string, unknown>>;
  readonly land: readonly string[];
  readonly gates: readonly { readonly at: readonly number[]; readonly ways: readonly string[] }[];
}

export function sketches(): SketchFile[] {
  return ['../content/levels/', './sketches/'].flatMap((path) => {
    const folder = new URL(path, import.meta.url);
    const names = readdirSync(folder).filter((name) => name.endsWith('.json'));
    return names.flatMap((name) => {
      const { draft, play } = JSON.parse(readFileSync(new URL(name, folder), 'utf8'));
      return draft ? [{ name, draft, land: play.land, gates: play.gates }] : [];
    });
  });
}
