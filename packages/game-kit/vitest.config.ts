// Unit tests only; the browser suite in conformance/ runs under Playwright (src/cli.ts).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
});
