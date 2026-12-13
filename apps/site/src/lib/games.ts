// Joins each game's page copy (a content entry in this app) with its manifest (`games/<id>/game.json`), validated
// against the Game Contract. Any disagreement throws, and so fails the build (packet K6, S3).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type GameManifest, manifestSchema } from '@toheplay/contract';

/** The page copy of one game, keyed by the game id. The title comes from the manifest, never from here. */
export interface GameEntry {
  /** The game id; the manifest at `games/<id>/game.json` must carry the same one. */
  readonly id: string;
  /** One sentence that says what the game is. */
  readonly hook: string;
  /** How to play, one to three short lines. */
  readonly howToPlay: readonly string[];
}

/** A game the site shows: its page copy and its parsed manifest. */
export interface SiteGame {
  readonly entry: GameEntry;
  readonly manifest: GameManifest;
}

export const MAX_HOW_TO_PLAY_LINES = 3;

/** Reads, validates and joins the manifest of every entry. Throws on the first problem, naming the game. */
export function loadGames(entries: readonly GameEntry[], gamesDir: string): SiteGame[] {
  const seen = new Set<string>();
  return entries.map((entry) => {
    if (seen.has(entry.id)) throw new Error(`site: two content entries for the game "${entry.id}"`);
    seen.add(entry.id);
    if (entry.hook.trim() === '') throw new Error(`site: the content entry "${entry.id}" has an empty hook`);
    const lines = entry.howToPlay.length;
    if (lines < 1 || lines > MAX_HOW_TO_PLAY_LINES) {
      throw new Error(`site: the content entry "${entry.id}" has ${lines} how-to-play lines, not 1 to 3`);
    }
    const manifest = readManifest(entry.id, gamesDir);
    if (manifest.id !== entry.id) {
      throw new Error(`site: the content entry "${entry.id}" and its manifest (id "${manifest.id}") disagree`);
    }
    return { entry, manifest };
  });
}

function readManifest(id: string, gamesDir: string): GameManifest {
  const path = join(gamesDir, id, 'game.json');
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(`site: the content entry "${id}" has no manifest at ${path}`, { cause: error });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`site: the manifest ${path} is not JSON`, { cause: error });
  }
  const result = manifestSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new Error(`site: the manifest ${path} is invalid: ${issues.join('; ')}`);
  }
  return result.data;
}
