// Unit tests (*.test.ts) and integration tests (*.int.test.ts) run together. Integration tests start their own
// throwaway PostgreSQL through Testcontainers and need Docker.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Pulling and starting a container can take a while on a cold machine.
    hookTimeout: 180_000,
    testTimeout: 30_000,
  },
});
