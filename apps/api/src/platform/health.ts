// Health routes. /api/health is liveness and never touches the database; /api/health/ready is readiness, 200 only
// while `select 1` answers.
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { type Database, pingDatabase } from './db.ts';
import { createRouter } from './http.ts';
import type { Logger } from './logger.ts';

const READY_TIMEOUT_MS = 2_000;

const Ok = z.object({ status: z.literal('ok') }).openapi('HealthOk');
const Unavailable = z.object({ status: z.literal('unavailable') }).openapi('HealthUnavailable');

const live = createRoute({
  method: 'get',
  path: '/health',
  tags: ['health'],
  summary: 'Liveness: the process answers. Does not touch the database.',
  responses: {
    200: { description: 'The process is up.', content: { 'application/json': { schema: Ok } } },
  },
});

const ready = createRoute({
  method: 'get',
  path: '/health/ready',
  tags: ['health'],
  summary: 'Readiness: the database answers `select 1`.',
  responses: {
    200: { description: 'Ready to serve.', content: { 'application/json': { schema: Ok } } },
    503: { description: 'The database does not answer.', content: { 'application/json': { schema: Unavailable } } },
  },
});

export function healthRoutes(db: Database, logger: Logger): OpenAPIHono {
  return createRouter()
    .openapi(live, (c) => c.json({ status: 'ok' as const }, 200))
    .openapi(ready, async (c) => {
      try {
        await pingDatabase(db, READY_TIMEOUT_MS);
        return c.json({ status: 'ok' as const }, 200);
      } catch (error) {
        logger.warn({ err: error }, 'health: database not ready');
        return c.json({ status: 'unavailable' as const }, 503);
      }
    });
}
