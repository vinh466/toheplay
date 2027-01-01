// The build every game shares: a self-contained static folder with relative URLs, and the game's game.json beside the
// entry, checked against the contract first. Spec: docs/architecture/contracts/game-contract.md §2. A game's whole
// vite.config.ts is
//
//   import { gameBuild } from '@toheplay/game-kit/vite';
//   export default gameBuild({ at: import.meta.url });
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { manifestSchema } from '@toheplay/contract';
import type { Plugin, UserConfig } from 'vite';

export interface GameBuild {
  /** The game's vite.config.ts: `import.meta.url`. */
  readonly at: string;
  /** What the game needs beyond what all do. */
  readonly plugins?: readonly Plugin[];
  /** Another build of the same game, which only tests use: `variants/<name>/` has its game.json and gets its dist/. */
  readonly variant?: string | undefined;
}

/** Emits game.json next to the entry, after checking it against the contract and the bundle. */
function gameManifest(at: string, folder: string): Plugin {
  return {
    name: 'toheplay-game-manifest',
    apply: 'build',
    // After Vite's own HTML plugin, which adds index.html to the bundle in this same hook.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const source = readFileSync(new URL(`${folder}game.json`, at), 'utf8');
      const result = manifestSchema.safeParse(JSON.parse(source));
      if (!result.success) this.error(`game.json does not parse: ${result.error.message}`);
      else if (!(result.data.entry in bundle)) this.error(`game.json names entry "${result.data.entry}", not built`);
      this.emitFile({ type: 'asset', fileName: 'game.json', source });
      // The pictures the hub shows (ADR-0013) are files of the game's folder, next to the entry.
      const { cover, poster, logo } = result.success ? result.data : {};
      for (const picture of [cover, poster, logo]) {
        if (picture === undefined) continue;
        this.emitFile({
          type: 'asset',
          fileName: picture,
          source: readFileSync(new URL(`./client/${picture}`, at)),
        });
      }
    },
  };
}

export function gameBuild({ at, plugins = [], variant }: GameBuild): UserConfig {
  const folder = variant ? `./variants/${variant}/` : './';
  return {
    root: fileURLToPath(new URL('./client', at)),
    base: './',
    publicDir: false,
    plugins: [...plugins, gameManifest(at, folder)],
    build: { outDir: fileURLToPath(new URL(`${folder}dist`, at)), emptyOutDir: true },
  };
}
