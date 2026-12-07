// The checked-in JSON Schema of game.json: where it lives and what it holds.
import { manifestJsonSchema } from '../src/manifest.ts';

/** schema/game-manifest.schema.json, generated; never edit it by hand. */
export const manifestSchemaFile = new URL('../schema/game-manifest.schema.json', import.meta.url);

/** The schema the file must hold. The test compares the parsed file with it; Biome owns the formatting. */
export function expectedManifestSchema(): Record<string, unknown> {
  return manifestJsonSchema();
}
