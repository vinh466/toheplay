// The API process: `pnpm dev` in development, the API image in prod. It never migrates (A2) and never installs the
// pg-boss schema (K8 I3): run `migrate` first; without it the API refuses to start.
import { serve } from '@hono/node-server';
import { buildApp, scheduledQueues } from './app.ts';
import { ConfigError, loadConfig } from './platform/config.ts';
import { createDb } from './platform/db.ts';
import { Jobs, JobsError } from './platform/jobs.ts';
import { createLogger } from './platform/logger.ts';
import { Outbox } from './platform/outbox.ts';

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
const outbox = new Outbox(db, logger);
const jobs = new Jobs(config.databaseUrl, scheduledQueues, logger);
const { http } = buildApp({
  db,
  logger,
  settings: { playersOrigin: config.playersOrigin, trustedProxyHops: config.trustedProxyHops },
  outbox,
  jobs,
});

try {
  await jobs.start();
} catch (error) {
  if (error instanceof JobsError) logger.error(error.message);
  else logger.error({ err: error }, 'api: jobs failed to start');
  await jobs.stop();
  await db.destroy();
  process.exit(1);
}
outbox.start();

const server = serve({ fetch: http.fetch, hostname: config.host, port: config.port }, (info) =>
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
  await outbox.stop();
  await jobs.stop();
  await db.destroy();
  logger.info('api: stopped');
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void shutdown(signal));
}
