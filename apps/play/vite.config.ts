// The Play zone's build (packet K5a, H1, H3, H15). JSX is compiled by Vite's own Oxc transform, from
// `"jsx": "react-jsx"` in tsconfig.json: no @vitejs/plugin-react, so no Fast Refresh; a reload is enough.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startHostGamesServer } from '@toheplay/game-kit';
import { defineConfig, type Plugin } from 'vite';
import { loadHubGames, parseGameOrigins } from './scripts/hub-games.ts';
import { webApp } from './scripts/web-app.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
// The root .env, as the stack and the API read it, so a changed port reaches the games server and `frame-ancestors`.
// A variable already set in the shell wins over the file.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const gamesDir = fileURLToPath(new URL('../../games', import.meta.url));
/** The E2E build: also knows the fixture games, and exposes `window.__toheTest` (H16). */
const e2e = process.env.TOHE_PLAY_E2E === '1';
const fixturesDir = fileURLToPath(new URL('./e2e/fixtures/games', import.meta.url));
const variantsDir = fileURLToPath(new URL('../../games/hello/variants', import.meta.url));

const VIRTUAL_GAMES = 'virtual:toheplay/games';

/** H3: the games the hub knows, from `games/*\/game.json`, validated; a bad manifest fails the build. */
function hubGames(): Plugin {
  const resolved = `\0${VIRTUAL_GAMES}`;
  return {
    name: 'toheplay-hub-games',
    resolveId(source) {
      return source === VIRTUAL_GAMES ? resolved : undefined;
    },
    load(id) {
      if (id !== resolved) return undefined;
      const games = loadHubGames(e2e ? [gamesDir, fixturesDir, variantsDir] : [gamesDir]);
      const origins = parseGameOrigins(process.env.VITE_TOHE_GAME_ORIGINS, games, process.env.TOHE_PLAYERS_ORIGIN);
      return `export const games = ${JSON.stringify(games)};\nexport const origins = ${JSON.stringify(origins)};\n`;
    },
  };
}

/** H15: in dev, the games server beside Vite, one game per host behind Caddy's `*.toheplay.localhost`. */
function devGamesServer(): Plugin {
  return {
    name: 'toheplay-dev-games-server',
    apply: 'serve',
    async configureServer(server) {
      const port = Number(process.env.TOHE_GAMES_PORT ?? 7400);
      const playersOrigin =
        process.env.TOHE_PLAYERS_ORIGIN ?? `https://toheplay.localhost:${process.env.TOHE_HTTPS_PORT ?? 8443}`;
      const games = await startHostGamesServer({ gamesDir, playersOrigin, port });
      server.config.logger.info(`  games: every games/*/dist on ${games.origin}, by host (game-<id>.<host>)`);
      server.httpServer?.once('close', () => void games.close());
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/play/',
  publicDir: false,
  // webApp(): the manifest, the icons and the service worker, in a build only (packet K5c).
  plugins: [hubGames(), devGamesServer(), webApp()],
  define: { __TOHE_E2E__: JSON.stringify(e2e) },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.TOHE_PLAY_PORT ?? 7300),
    strictPort: true,
    // The development host runs out of inotify watches.
    watch: { usePolling: true, interval: 500 },
    fs: { allow: [repoRoot] },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      onLog(level, log, handler) {
        // React Router marks its modules "use client" for React Server Components, which an SPA does not use.
        if (log.code === 'MODULE_LEVEL_DIRECTIVE') return;
        handler(level, log);
      },
    },
  },
});
