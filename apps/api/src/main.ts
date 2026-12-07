// The API process: `pnpm dev` in development, the API image in prod. It never migrates (A2): run `migrate` first.
import { serve } from '@hono/node-server';
import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './platform/config.ts';
import { createDb } from './platform/db.ts';
import { createLogger } from './platform/logger.ts';

const SHUTDOWN_GRACE_MS = 10_000;

function readConfig() {
  try {
    return loadConfig();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`api: ${error.message}`);
    process.exit(1);
  }
}

const config = readConfig();
const logger = createLogger(config.logLevel);
const db = createDb(config.databaseUrl, logger);
const app = buildApp({ db, logger });

const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) =>
  logger.info({ address: info.address, port: info.port }, 'api: listening'),
);

let stopping = false;
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'api: shutting down');
  setTimeout(() => {
    logger.error('api: shutdown took too long, exiting');
    process.exit(1);
  }, SHUTDOWN_GRACE_MS).unref();
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    if ('closeIdleConnections' in server) server.closeIdleConnections();
  });
  await db.destroy();
  logger.info('api: stopped');
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void shutdown(signal));
}
