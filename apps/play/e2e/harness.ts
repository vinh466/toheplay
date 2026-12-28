// The E2E harness (packets K5a, H16, and K5b, B11): Playwright's global setup. It starts a throwaway stack with the
// fixture games on the shelf (stack.ts) and hands its origins, database and code key to the tests in the environment.
//
// With `TOHE_E2E_BASE_URL` set, it starts nothing: the tests drive that deployed stack and query
// `TOHE_E2E_DATABASE_URL`, and make codes with `TOHE_E2E_IDENTITY_CODE_KEY` (K9b). Only sync.spec.ts and csp.spec.ts
// run then, in Chromium only (playwright.config.ts); the stack must be on this machine (`*.localhost`), and on port
// 443 Chromium connects to `TOHE_E2E_CONNECT_TO` (deploy/cluster/run.sh sets all four).
import { GAME_HOST_PREFIX } from '@toheplay/contract';
import { BASE_URL_ENV, deployedChromiumArgs, deployedOrigin, refuseNonLocal } from './deployed.ts';
import { type Stack, startStack } from './stack.ts';

/**
 * Chromium's own flag to accept the self-signed certificate. Playwright's `ignoreHTTPSErrors` lets pages load, but
 * Chromium still refuses to register a service worker whose script came with a certificate error ("An SSL
 * certificate error occurred when fetching the script", Chromium 159, 2026-12-13); the flag lets it (packet K5c).
 */
export const CHROMIUM_ARGS = ['--ignore-certificate-errors'];

/** Chromium's flags: `CHROMIUM_ARGS`, and against a deployed stack on port 443 the rules that reach it (K9b, E3). */
export function chromiumArgs(): string[] {
  return [...CHROMIUM_ARGS, ...deployedChromiumArgs(process.env[BASE_URL_ENV], process.env)];
}

/** The environment through which the harness hands the origins to the tests. */
export const PLAY_ENV = 'TOHE_E2E_PLAY_ORIGIN';
export const GAMES_ENV = 'TOHE_E2E_GAME_ORIGINS';
/** The inputs of packet K5b's B11: a deployed stack's players' origin, its database, and its code key. */
export { ALLOW_PROD_ENV, BASE_URL_ENV, CONNECT_TO_ENV } from './deployed.ts';
export const DATABASE_ENV = 'TOHE_E2E_DATABASE_URL';
export const CODE_KEY_ENV = 'TOHE_E2E_IDENTITY_CODE_KEY';
/** Whether the suite runs against a deployed stack (`TOHE_E2E_BASE_URL`). */
export function againstDeployedStack(): boolean {
  return Boolean(process.env[BASE_URL_ENV]);
}

/** The stack's database and code key, as the harness or the caller set them. */
export function e2eBackend(): { databaseUrl: string; codeKey: string } {
  const databaseUrl = process.env[DATABASE_ENV];
  const codeKey = process.env[CODE_KEY_ENV];
  if (!databaseUrl || !codeKey) {
    throw new Error(
      `the E2E stack is not set: start the suite with "pnpm e2e", or set ${DATABASE_ENV} and ${CODE_KEY_ENV}`,
    );
  }
  return { databaseUrl, codeKey };
}

/** The Play build's origin and each game's, as the harness set them. */
export function e2eOrigins(): { play: string; games: Record<string, string> } {
  const play = process.env[PLAY_ENV];
  const games = process.env[GAMES_ENV];
  if (!play || !games) throw new Error('the E2E harness did not run: start the suite with "pnpm e2e"');
  return { play, games: JSON.parse(games) as Record<string, string> };
}

/** Hands a stack to the helpers of support.ts, in this process and in the tests' workers. */
export function publishStack(stack: Stack): void {
  process.env[PLAY_ENV] = stack.play;
  process.env[GAMES_ENV] = JSON.stringify(stack.games);
  process.env[DATABASE_ENV] = stack.databaseUrl;
  process.env[CODE_KEY_ENV] = stack.codeKey;
}

/** The games a deployed stack knows, in the order of the chart's `knownGames` (deploy/cluster/values.yaml). */
const DEPLOYED_GAMES = ['hello', 'tap-merge', 'hex-defense'];

export default async function globalSetup(): Promise<() => Promise<void>> {
  const baseUrl = process.env[BASE_URL_ENV];
  if (baseUrl) {
    // A deployed stack: nothing to start. The players' origin, and each game on game-<id>.<host> (ADR-0010).
    const origin = deployedOrigin(baseUrl, process.env);
    refuseNonLocal(origin);
    e2eBackend();
    process.env[PLAY_ENV] = origin;
    const { host } = new URL(origin);
    process.env[GAMES_ENV] = JSON.stringify(
      Object.fromEntries(DEPLOYED_GAMES.map((id) => [id, `https://${GAME_HOST_PREFIX}${id}.${host}`])),
    );
    return async () => {};
  }
  const stack = await startStack('fixtures');
  publishStack(stack);
  return stack.close;
}
