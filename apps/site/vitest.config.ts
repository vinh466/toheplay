// Unit and fixture tests of the site's own code: the game loader and the build scripts. The pages themselves are
// checked by `build` (scripts/check-pages.ts).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
});
