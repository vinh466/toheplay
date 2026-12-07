import type { AppSettings } from '../../src/app.ts';

// The players' origin and proxy hops the tests run with (the dev defaults).
export const PLAYERS_ORIGIN = 'https://toheplay.localhost:8443';
export const testSettings: AppSettings = { playersOrigin: PLAYERS_ORIGIN, trustedProxyHops: 1 };
