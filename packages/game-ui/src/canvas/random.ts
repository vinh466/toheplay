// The random numbers of the kit's effects (particles, shake). A game takes all its randomness from the session's seed
// (contract §11), effects included, so the kit never calls Math.random; the PRNG is the rules' one (contract §9).
import { nextFloat, rngFromSeed } from '@toheplay/rules';

/** Mixed into the seed, so the effects never draw the same numbers as the game's rules from the same seed. */
export const EFFECTS_SALT = 0x9e3779b9;

/** Floats in [0, 1) for effects, from the session's seed. Never share it with the rules. */
export function effectsRandom(seed: number): () => number {
  let state = rngFromSeed((seed ^ EFFECTS_SALT) >>> 0);
  return () => {
    const draw = nextFloat(state);
    state = draw.state;
    return draw.value;
  };
}
