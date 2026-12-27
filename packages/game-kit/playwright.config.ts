// The conformance suite (packet K10): Chromium and WebKit (decision C1). Run it through `src/cli.ts`, which hands
// the games over; `pnpm conformance` at the root runs it for every game.
import { defineConfig, devices } from '@playwright/test';
import { networkReporter, resultsFolder, testWorkers } from './conformance/playwright.ts';

export default defineConfig({
  testDir: './conformance',
  testMatch: '*.spec.ts',
  outputDir: resultsFolder('conformance'),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: testWorkers(),
  reporter: [['list'], ...(process.env.CI ? [['github'] as const] : []), [networkReporter]],
  timeout: 30_000,
  // A failure keeps its trace in the output folder, which CI uploads.
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
