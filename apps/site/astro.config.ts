// The Discover zone: static pages at `/` on the players' host (ADR-0002, ADR-0006). Pages and checks: packet K6.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

/** The public base URL; canonical and Open Graph URLs come from it (packet K6, S5). */
const site = process.env.SITE_URL ?? 'https://toheplay.localhost:8443';

/** Where the games live; the build reads each game's `game.json` from here (packet K6, S3). */
const gamesDir = fileURLToPath(new URL('../../games/', import.meta.url));

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  server: { host: '127.0.0.1', port: Number(process.env.TOHE_SITE_PORT ?? 7200) },
  vite: {
    define: { __TOHE_GAMES_DIR__: JSON.stringify(gamesDir) },
    // The development host runs out of inotify watches: watch by polling (docs/guides/development.md, Watchers).
    server: { watch: { usePolling: true } },
  },
});
