// The entry zone: the closed entry page and the privacy notice at `/` on the players' host (ADR-0002, ADR-0009).
// Static, no JavaScript, never indexed. Pages and checks: packets K6 and K6b.
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  server: { host: '127.0.0.1', port: Number(process.env.TOHE_SITE_PORT ?? 7200) },
  vite: {
    // The development host runs out of inotify watches: watch by polling (docs/guides/development.md, Watchers).
    server: { watch: { usePolling: true } },
  },
});
