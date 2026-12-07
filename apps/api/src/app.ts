// Builds the whole HTTP app: the platform's routes, then each module's routes (none yet; K8 adds identity and saves
// through their index.ts).
import type { Database } from './platform/db.ts';
import { healthRoutes } from './platform/health.ts';
import { createHttpApp, type HttpApp } from './platform/http.ts';
import type { Logger } from './platform/logger.ts';

export interface AppDependencies {
  readonly db: Database;
  readonly logger: Logger;
}

export function buildApp({ db, logger }: AppDependencies): HttpApp {
  const app = createHttpApp(logger);
  app.route('/', healthRoutes(db, logger));
  return app;
}
