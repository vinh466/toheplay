// Builds Hex Defense into dist/, as games/hello does: a self-contained static folder with relative URLs (base './') and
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

/**
 * What Three.js brings for materials the game does not have: shaders, by their names in its `ShaderChunk`. The game's
 * light is a plain one. `test/shaders.test.ts` looks into the shaders of every material the game does use.
 */
export const LEFT_OUT = [
  // The standard and the physical material.
  'meshphysical_vert',
  'meshphysical_frag',
  'lights_physical_pars_fragment',
  'lights_physical_fragment',
  'transmission_pars_fragment',
  'transmission_fragment',
  'iridescence_pars_fragment',
  'iridescence_fragment',
  'clearcoat_pars_fragment',
  'clearcoat_normal_fragment_begin',
  'clearcoat_normal_fragment_maps',
  'roughnessmap_pars_fragment',
  'roughnessmap_fragment',
  'metalnessmap_pars_fragment',
  'metalnessmap_fragment',
  // Shining, drawn, moulded, and the one that shows which way a side looks.
  'meshphong_vert',
  'meshphong_frag',
  'lights_phong_pars_fragment',
  'lights_phong_fragment',
  'meshtoon_vert',
  'meshtoon_frag',
  'lights_toon_pars_fragment',
  'lights_toon_fragment',
  'gradientmap_pars_fragment',
  'meshmatcap_vert',
  'meshmatcap_frag',
  'meshnormal_vert',
  'meshnormal_frag',
  // Points, sprites and dashed lines.
  'points_vert',
  'points_frag',
  'map_particle_pars_fragment',
  'map_particle_fragment',
  'sprite_vert',
  'sprite_frag',
  'linedashed_vert',
  'linedashed_frag',
];
/** A table of numbers that packs badly, and that only the standard and the physical material look into. */
const TABLE = /^const DATA = new Uint16Array\( \[[\s\dxa-f,]*\] \);$/m;

/** Leaves them out, 11 kB of what a phone waits for before the first picture. */
function withoutUnusedShaders(): Plugin {
  return {
    name: 'toheplay-without-unused-shaders',
    apply: 'build',
    enforce: 'pre',
    transform: {
      filter: { id: /\/three\/build\/three\.module\.js$/ },
      handler(source) {
        let code = source;
        const replace = (what: string, part: RegExp, by: string) => {
          // A new Three.js may name them otherwise. Then someone must look.
          if (!part.test(code)) this.error(`three has no ${what} any more: see LEFT_OUT in vite.config.ts`);
          code = code.replace(part, () => by);
        };
        for (const name of LEFT_OUT) {
          // A whole shader lies under another name than the one it is asked for by.
          const kept = new RegExp(`^\\t${name}: ([\\w$]+),?$`, 'm').exec(code)?.[1] ?? name;
          const part = new RegExp(`^(?:var|const) ${kept.replace('$', '\\$')} = "(?:[^"\\\\]|\\\\.)*";$`, 'm');
          replace(
            `shader part "${name}"`,
            part,
            `const ${kept} = "#error left out of this build, see vite.config.ts";`,
          );
        }
        replace('table for the physical material', TABLE, 'const DATA = new Uint16Array( 0 );');
        return { code, map: null };
      },
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('./client', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [withoutSketches(), withoutUnusedShaders(), gameManifest(), otherLicences()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true,
    // The first script in one file. Otherwise what a later part shares with it is cut out into small files, which cost
    // more than they carry: 1.5 kB of what a phone waits for before the first picture.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'first', tags: ['$initial'] }] } } },
    // Three.js asks for its licence in every copy.
    license: { fileName: LICENCES },
  },
});
