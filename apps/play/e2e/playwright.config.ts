// The Play hub's end-to-end suite (packet K5a, H16): the whole hub with games/hello and the fixture games, in
// Chromium and WebKit. The harness (harness.ts) serves everything over HTTPS on 127.0.0.1.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { CHROMIUM_ARGS } from './harness.ts';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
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
