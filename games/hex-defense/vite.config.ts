// Builds Thủ Thành into dist/, as games/hello does: a self-contained static folder with relative URLs (base './') and
// its game.json, which is validated against the contract first. Spec: docs/architecture/contracts/game-contract.md §2.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manifestSchema } from '@toheplay/contract';
import { defineConfig, type Plugin } from 'vite';

const LICENCES = 'licenses.md';
const manifestFile = fileURLToPath(new URL('./game.json', import.meta.url));

/** Emits game.json next to the entry, after checking it against the contract and the bundle. */
function gameManifest(): Plugin {
  return {
    name: 'toheplay-game-manifest',
    apply: 'build',
    // After Vite's own HTML plugin, which adds index.html to the bundle in this same hook.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const source = readFileSync(manifestFile, 'utf8');
      const result = manifestSchema.safeParse(JSON.parse(source));
      if (!result.success) this.error(`game.json does not parse: ${result.error.message}`);
      else if (!(result.data.entry in bundle)) this.error(`game.json names entry "${result.data.entry}", not built`);
      this.emitFile({ type: 'asset', fileName: 'game.json', source });
      // The pictures the hub shows (ADR-0013) are files of the game's folder, next to the entry.
      const { cover, poster, logo } = result.success ? result.data : {};
      for (const picture of [cover, poster, logo]) {
        if (picture === undefined) continue;
        const file = fileURLToPath(new URL(`./client/${picture}`, import.meta.url));
        this.emitFile({ type: 'asset', fileName: picture, source: readFileSync(file) });
      }
    },
  };
}

/** The reader of packed models is a part of Three.js with an author and a licence of its own. */
function decoderLicence(): Plugin {
  return {
    name: 'toheplay-decoder-licence',
    apply: 'build',
    enforce: 'post',
    writeBundle({ dir = '' }) {
      const licence = readFileSync(fileURLToPath(new URL('./node_modules/meshoptimizer/LICENSE.md', import.meta.url)));
      appendFileSync(join(dir, LICENCES), `\n## meshoptimizer (inside three)\n\n${licence}`);
    },
  };
}

/** Leaves the sketch out of a level's file: it is for whoever draws the level, and no phone reads it. */
export function withoutSketches(): Plugin {
  return {
    name: 'toheplay-without-sketches',
    // Before Vite turns the JSON into a module.
    enforce: 'pre',
    transform: {
      filter: { id: /\/content\/levels\/[^/]+\.json$/ },
      handler(source) {
        const { draft: _draft, ...level } = JSON.parse(source) as Record<string, unknown>;
        return { code: JSON.stringify(level), map: null };
      },
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('./client', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [withoutSketches(), gameManifest(), decoderLicence()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    // Three.js asks for its licence in every copy.
    license: { fileName: LICENCES },
  },
});
