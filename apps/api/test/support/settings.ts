import { DEFAULT_SAVE_BYTES } from '@toheplay/contract';
import type { AppSettings } from '../../src/app.ts';

// The players' origin, proxy hops and known games the tests run with (the dev values), plus `big`, a game with the
// largest save budget.
export const PLAYERS_ORIGIN = 'https://toheplay.localhost:8443';
export const BIG_GAME_SAVE_BYTES = 1024 * 1024;
export const testSettings: AppSettings = {
  playersOrigin: PLAYERS_ORIGIN,
  trustedProxyHops: 1,
  knownGames: [
    { id: 'hello', saveBytes: DEFAULT_SAVE_BYTES },
    { id: 'big', saveBytes: BIG_GAME_SAVE_BYTES },
  ],
};
