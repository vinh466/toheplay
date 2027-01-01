// Builds hello into dist/, as every game is built (packages/game-kit/src/vite.ts).
//
// With TOHE_HELLO_VARIANT=<name> it builds variants/<name>/ into variants/<name>/dist/ instead: the same game with that
// folder's game.json and screen.ts. Only tests use a variant: no hub lists it (packet whole-screen, W6).
import { fileURLToPath } from 'node:url';
import { gameBuild } from '@toheplay/game-kit/vite';
import type { Plugin } from 'vite';

const variant = process.env.TOHE_HELLO_VARIANT;

/** Puts the variant's files in the place of hello's own. */
function useVariant(): Plugin {
  const own = new Map(
    ['../game.json', './screen.ts'].map((file) => [
      file,
      fileURLToPath(new URL(`./variants/${variant}/${file.split('/').at(-1)}`, import.meta.url)),
    ]),
  );
  return {
    name: 'toheplay-hello-variant',
    enforce: 'pre',
    resolveId: (source) => (variant ? own.get(source) : undefined),
  };
}

export default gameBuild({ at: import.meta.url, variant, plugins: [useVariant()] });
