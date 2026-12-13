// The conformance suite (packet K10): Chromium and WebKit (decision C1). Run it through `src/cli.ts`, which hands
// the games over; `pnpm conformance` at the root runs it for every game.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './conformance',
  testMatch: '*.spec.ts',
  // Outside the repository, so a run leaves nothing to ignore.
  outputDir: join(tmpdir(), 'toheplay-conformance-results'),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  timeout: 30_000,
  // A failure keeps its trace in the output folder, which CI uploads.
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
