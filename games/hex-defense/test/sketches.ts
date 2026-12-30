// Every sketch there is, with the cells that came of it: those of the game's levels, and the sixteen lands of the trial
// for one player (test/sketches/), which have no waves yet and are where the next levels begin.
import { readdirSync, readFileSync } from 'node:fs';
import type { Cells } from '../sketch/draw.ts';

export interface SketchFile {
  readonly name: string;
  readonly draft: Readonly<Record<string, unknown>>;
  readonly map: Cells;
}

export function sketches(): SketchFile[] {
  return ['../content/levels/', './sketches/'].flatMap((path) => {
    const folder = new URL(path, import.meta.url);
    const names = readdirSync(folder).filter((name) => name.endsWith('.json'));
    return names.flatMap((name) => {
      const { draft, play } = JSON.parse(readFileSync(new URL(name, folder), 'utf8'));
      if (!draft) return [];
      const { land, gates, heights, slopes, rivers } = play;
      return [{ name, draft, map: { land, gates, heights, ...(slopes && { slopes }), ...(rivers && { rivers }) } }];
    });
  });
}
