// The Play hub's end-to-end suite (packets K5a, H16, and K5b, B11): the whole hub with games/hello and the fixture
// games, against its own API and database, in Chromium and WebKit. The harness (harness.ts) serves everything over
// HTTPS on 127.0.0.1. With TOHE_E2E_BASE_URL set, only sync.spec.ts runs, against that stack.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { againstDeployedStack, CHROMIUM_ARGS } from './harness.ts';

export default defineConfig({
  testDir: '.',
  testMatch: againstDeployedStack() ? 'sync.spec.ts' : '*.spec.ts',
  globalSetup: './harness.ts',
  // Outside the repository, so a run leaves nothing to ignore.
  outputDir: join(tmpdir(), 'toheplay-play-e2e-results'),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  timeout: 30_000,
  use: {
    // The harness's certificate is self-signed.
    ignoreHTTPSErrors: true,
    // A failure keeps its trace in the output folder, which CI uploads.
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: CHROMIUM_ARGS } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
