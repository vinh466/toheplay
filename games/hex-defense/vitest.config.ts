// Tests run from the package root; vite.config.ts roots the build at client/.
import { defineConfig } from 'vitest/config';

/**
 * Whole games played by bots, whole lands built, pictures drawn: two seconds and more each, alone on a quiet machine.
 * `pnpm check` leaves them out (`--project '!slow'`); `pnpm test`, and with it CI, runs all.
 */
const SLOW = [
  'bots',
  'camera',
  'figures',
  'journey',
  'light',
  'lightmap',
  'models',
  'near',
  'scene',
  'sketch',
  'studio-bench',
  'studio-draft',
  'studio-shelf',
  'studio-view',
  'studio-work',
  'tally',
  'trial',
  'world',
].map((name) => `test/${name}.test.ts`);

export default defineConfig({
  test: {
    // Whole lands are built and whole games played here: seconds of work on a busy machine, not a test that hangs.
    testTimeout: 30_000,
    projects: [
      { extends: true, test: { name: 'quick', include: ['test/**/*.test.ts'], exclude: SLOW } },
      { extends: true, test: { name: 'slow', include: SLOW } },
    ],
  },
});
