// Unit tests on Node: the session, the save queue, the store's rules, the watcher and the restart (packet K5a, H16).
// The Dexie store and the whole hub run in real browsers under Playwright (e2e/).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
});
