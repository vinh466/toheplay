// Checks a build of the Play zone (packet K5a, H16; packet K5c, O2). Fails when:
// - the test hook of the E2E build (`window.__toheTest`) reached a normal build;
// - the hub's service worker is missing, or does not list every built file and nothing else.
// Usage: node scripts/check-dist.ts <dist dir>.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { HUB_WORKER_FILE, readHubWorkerConfig } from './hub-sw.ts';

/** Written after this check by scripts/measure-js.ts: a measurement of the build, not a file the hub serves. */
const MEASUREMENT_FILE = 'budget.json';

/** Every file of a build, as `/`-separated paths relative to it, sorted. */
function builtFiles(dist: string): string[] {
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

/** What is wrong with the build in `dist`, one line each; empty when nothing is. */
export function checkDist(dist: string): string[] {
  const problems: string[] = [];
  const files = builtFiles(dist);
  const hooked = files.filter(
    (file) => /\.(m?js|html)$/.test(file) && readFileSync(join(dist, file), 'utf8').includes('__toheTest'),
  );
  if (hooked.length > 0) problems.push(`the E2E test hook is in the build: ${hooked.join(', ')}`);

  const worker = join(dist, HUB_WORKER_FILE);
  const config = existsSync(worker) ? readHubWorkerConfig(readFileSync(worker, 'utf8')) : undefined;
  if (!config) {
    problems.push(`the build has no service worker written by the build at ${HUB_WORKER_FILE}`);
    return problems;
  }
  const expected = files.filter((file) => file !== HUB_WORKER_FILE && file !== MEASUREMENT_FILE);
  const listed = new Set(config.files);
  const missing = expected.filter((file) => !listed.has(file));
  const extra = config.files.filter((file) => !expected.includes(file));
  if (missing.length > 0) problems.push(`the service worker does not list ${missing.join(', ')}`);
  if (extra.length > 0) problems.push(`the service worker lists files the build does not hold: ${extra.join(', ')}`);
  if (!listed.has(config.index)) problems.push(`the service worker's index ${config.index} is not listed`);
  return problems;
}

function main(args: string[]): number {
  const problems = checkDist(resolve(args[0] ?? 'dist'));
  for (const problem of problems) console.error(`check-dist: ${problem}`);
  if (problems.length > 0) return 1;
  console.log('check-dist: no test hook in the build; the service worker lists every built file');
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
