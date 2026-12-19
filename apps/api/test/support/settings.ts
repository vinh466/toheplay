import { randomBytes } from 'node:crypto';
import { DEFAULT_SAVE_BYTES } from '@toheplay/contract';
import type { AppSettings } from '../../src/app.ts';

// The players' origin and known games the tests run with (the dev values), plus `big`, a game with the largest save
// budget, and a code key drawn per test run.
export const PLAYERS_ORIGIN = 'https://toheplay.localhost:8443';
export const BIG_GAME_SAVE_BYTES = 1024 * 1024;
export const TEST_CODE_KEY = randomBytes(32);
export const testSettings: AppSettings = {
  playersOrigin: PLAYERS_ORIGIN,
  identityCodeKey: TEST_CODE_KEY,
  // Never reached: the harness stands in for the provider (fake-provider.ts), and sign-in-provider.int.test.ts runs
  // the mock provider in a container with its own settings.
  oidc: { issuer: new URL('http://localhost:1/tohe'), clientId: 'toheplay', clientSecret: 'unused' },
  knownGames: [
    { id: 'hello', saveBytes: DEFAULT_SAVE_BYTES },
    { id: 'big', saveBytes: BIG_GAME_SAVE_BYTES },
  ],
};
