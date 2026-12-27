// The Play hub's end-to-end suite (packets K5a, H16, and K5b, B11): the whole hub with games/hello and the fixture
// games, against its own API and database, in Chromium and WebKit. The harness (harness.ts) serves everything over
// HTTPS on 127.0.0.1. With TOHE_E2E_BASE_URL set, only sync.spec.ts and csp.spec.ts run, against that stack, in
// Chromium only: the cluster is reached through a Chromium flag (harness.ts, chromiumArgs), and WebKit is the in-process
// run's (packet K9b, E4).
import { defineConfig, devices } from '@playwright/test';
import { networkReporter, resultsFolder, testWorkers } from '@toheplay/game-kit/playwright';
import { againstDeployedStack, chromiumArgs } from './harness.ts';

const deployed = againstDeployedStack();

export default defineConfig({
  testDir: '.',
  testMatch: deployed ? ['sync.spec.ts', 'csp.spec.ts'] : '*.spec.ts',
  globalSetup: './harness.ts',
  outputDir: resultsFolder('play-e2e'),
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: testWorkers(),
  reporter: [['list'], ...(process.env.CI ? [['github'] as const] : []), [networkReporter]],
  timeout: 30_000,
  use: {
    // The harness's certificate is self-signed.
    ignoreHTTPSErrors: true,
    // A failure keeps its trace in the output folder, which CI uploads.
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: chromiumArgs() } } },
    ...(deployed ? [] : [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }]),
  ],
});
