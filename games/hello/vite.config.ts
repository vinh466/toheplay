// Builds hello into dist/: a self-contained static folder with relative URLs (base './') and its game.json, which is
// validated against the contract first. Spec: docs/architecture/contracts/game-contract.md §2.
//
// With TOHE_HELLO_VARIANT=<name> it builds variants/<name>/ into variants/<name>/dist/ instead: the same game with that
// folder's game.json and screen.ts. Only tests use a variant: no hub lists it (packet whole-screen, W6).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { manifestSchema } from '@toheplay/contract';
import { defineConfig, type Plugin } from 'vite';

const variant = process.env.TOHE_HELLO_VARIANT;
const folder = variant ? `./variants/${variant}/` : './';
const manifestFile = fileURLToPath(new URL(`${folder}game.json`, import.meta.url));

/** Puts the variant's files in the place of hello's own. */
function useVariant(): Plugin {
  const own = new Map(
    ['../game.json', './screen.ts'].map((file) => [
      file,
      fileURLToPath(new URL(`${folder}${file.split('/').at(-1)}`, import.meta.url)),
    ]),
  );
  return {
    name: 'toheplay-hello-variant',
    enforce: 'pre',
    resolveId: (source) => (variant ? own.get(source) : undefined),
  };
}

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

export default defineConfig({
  root: fileURLToPath(new URL('./client', import.meta.url)),
  base: './',
  publicDir: false,
  plugins: [useVariant(), gameManifest()],
  build: {
    outDir: fileURLToPath(new URL(`${folder}dist`, import.meta.url)),
    emptyOutDir: true,
  },
});
