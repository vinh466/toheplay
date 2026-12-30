// Tests run from the package root; vite.config.ts roots the build at client/.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Whole lands are built and whole games played here: seconds of work on a busy machine, not a test that hangs.
    testTimeout: 30_000,
    include: ['test/**/*.test.ts'],
  },
});
