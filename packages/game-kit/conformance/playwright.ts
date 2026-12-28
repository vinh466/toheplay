// What the browser suites share on a developer's machine (packet local-loop, L4 and L5): how many workers they use, and
// a reporter that says when a failure may be the machine's. Both Playwright configurations read this file. It is here and
// not in src/, because the games image takes the package's dist/ and nothing of Playwright may reach it.
//
// L5: Chromium drops every open connection with `net::ERR_NETWORK_CHANGED` when an IPv4 address appears on or leaves
// the machine. Starting a container does not do that; making or removing a Docker network does: any project's
// `docker compose up` and `down`, this one's `pnpm stack:up`, `stack:down` and `pnpm cluster` among them. No Chromium
// flag turns it off, and a lock in this repository would not stop another project, so the suites say it instead:
// retries stay 0, and the failure stays a failure.
import { type ChildProcess, spawn } from 'node:child_process';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/** Workers on a developer's machine, which runs other work too `[A]`. */
const LOCAL_WORKERS = 4;

/** `TOHE_TEST_WORKERS`; without it 4, or in CI Playwright's own default, half the cores. */
export function testWorkers(env: NodeJS.ProcessEnv = process.env): number | string {
  const raw = env.TOHE_TEST_WORKERS;
  if (!raw) return env.CI ? '50%' : LOCAL_WORKERS;
  if (!/^[1-9]\d*$/.test(raw)) throw new Error(`TOHE_TEST_WORKERS must be a whole number from 1, got "${raw}"`);
  return Number(raw);
}

/**
 * Where a suite keeps the traces of its failures. In CI the system's temp folder, which the workflow uploads; here the
 * checkout's git-ignored `.dev/`, since Playwright empties the folder first and another worktree may be running too.
 */
export function resultsFolder(suite: string, env: NodeJS.ProcessEnv = process.env): string {
  const name = `toheplay-${suite}-results`;
  return env.CI ? join(tmpdir(), name) : fileURLToPath(new URL(`../../../.dev/${name}`, import.meta.url));
}

/** One IPv4 address that appeared or left, as `ip monitor` printed it. */
export interface AddressChange {
  readonly at: number;
  readonly what: string;
}

export interface FailedTest {
  readonly title: string;
  readonly from: number;
  readonly to: number;
}

/** The lines to print: the failed tests that ran while the machine's network changed. Empty when there are none. */
export function networkNotes(failed: readonly FailedTest[], changes: readonly AddressChange[]): string[] {
  const hit = failed
    .map((test) => ({ test, during: changes.filter((change) => change.at >= test.from && change.at <= test.to) }))
    .filter(({ during }) => during.length > 0);
  if (hit.length === 0) return [];
  return [
    `The machine's network changed during ${hit.length} of ${failed.length} failed tests, which makes Chromium drop its`,
    'connections (ERR_NETWORK_CHANGED). Usually something made or removed a Docker network. Run these again:',
    ...hit.map(({ test, during }) => `  ${test.title} (${during.map((change) => change.what).join('; ')})`),
  ];
}

/** The path a Playwright configuration names to use the reporter below. */
export const networkReporter = fileURLToPath(import.meta.url);

/** Watches the machine's IPv4 addresses with `ip monitor` (Linux; without it the reporter stays silent). */
export default class NetworkReporter implements Reporter {
  readonly #changes: AddressChange[] = [];
  readonly #failed: FailedTest[] = [];
  #monitor: ChildProcess | undefined;

  onBegin(): void {
    const monitor = spawn('ip', ['-4', '-o', 'monitor', 'address'], { stdio: ['ignore', 'pipe', 'ignore'] });
    monitor.on('error', () => {});
    monitor.stdout.setEncoding('utf8').on('data', (text: string) => {
      const at = Date.now();
      for (const line of text.split('\n')) {
        const [, gone, name, address] = /^(Deleted )?\d+:\s+(\S+)\s+inet (\S+)/.exec(line) ?? [];
        if (name) this.#changes.push({ at, what: `${name} ${address} ${gone ? 'left' : 'appeared'}` });
      }
    });
    // Never keeps the run alive, and ends with it. A run that is killed leaves it until the network next changes: its
    // pipe is gone then, so it ends.
    monitor.unref();
    (monitor.stdout as Socket).unref();
    process.once('exit', () => monitor.kill());
    this.#monitor = monitor;
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === 'skipped' || result.status === test.expectedStatus) return;
    const from = result.startTime.getTime();
    this.#failed.push({ title: test.titlePath().filter(Boolean).join(' › '), from, to: from + result.duration });
  }

  onEnd(): void {
    this.#monitor?.kill();
    for (const line of networkNotes(this.#failed, this.#changes)) console.error(line);
  }

  printsToStdio(): boolean {
    return false;
  }
}
