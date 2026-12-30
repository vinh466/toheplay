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

/** What comes with the game and has an author of its own, beside the packages that Vite lists. */
const OTHERS = {
  // A part of Three.js, the reader of packed models.
  'meshoptimizer (inside three)': './node_modules/meshoptimizer/LICENSE.md',
  'Nunito, a typeface': './client/ui/letters/OFL.txt',
} as const;

function otherLicences(): Plugin {
  return {
    name: 'toheplay-other-licences',
    apply: 'build',
    enforce: 'post',
    writeBundle({ dir = '' }) {
      for (const [name, file] of Object.entries(OTHERS)) {
        const licence = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
        appendFileSync(join(dir, LICENCES), `\n## ${name}\n\n${licence}`);
      }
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

/** The parts of Three.js's shaders that only its physical materials use. The game has none: its light is a plain one. */
const PHYSICAL = [
  'lights_physical_pars_fragment',
  'lights_physical_fragment',
  'transmission_pars_fragment',
  'transmission_fragment',
  'iridescence_fragment',
  'envmap_physical_pars_fragment',
];

/**
 * Leaves them out, 8 kB of what a phone waits for before the first picture. A material that needs them says so where its
 * shader is made; borders.test.ts keeps such materials out of the game.
 */
function withoutPhysicalShaders(): Plugin {
  return {
    name: 'toheplay-without-physical-shaders',
    apply: 'build',
    enforce: 'pre',
    transform: {
      filter: { id: /\/three\/build\/three\.module\.js$/ },
      handler(source) {
        let code = source;
        for (const name of PHYSICAL) {
          const part = new RegExp(`^var ${name} = "(?:[^"\\\\]|\\\\.)*";$`, 'm');
          // A new Three.js may name them otherwise. Then someone must look.
          if (!part.test(code))
            this.error(`three has no shader part "${name}" any more: see PHYSICAL in vite.config.ts`);
          code = code.replace(part, `var ${name} = "#error left out of this build, see vite.config.ts";`);
        }
        return { code, map: null };
      },
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('./client', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [withoutSketches(), withoutPhysicalShaders(), gameManifest(), otherLicences()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    // Three.js asks for its licence in every copy.
    license: { fileName: LICENCES },
  },
});
