// Scheduled jobs on pg-boss (ADR-0006; packet K8, decision I3), in its own schema on the API's database, `tohe_pgboss`
// (ADR-0011).
//
// - The schema is installed or upgraded only by the `migrate` entry point (`installJobs`), which also creates every
//   queue (`partition: false`) and stores every cron schedule (UTC). The API never changes it: it starts pg-boss with
//   `migrate: false`, which throws when the schema is missing or older than this release needs, and checks that every
//   queue it works on and its schedule exist. Either failure stops the API with a message naming `pnpm db:migrate`.
// - A module declares its queues (name and cron) statically, so `migrate` can install them without building the
//   app, and registers the handlers on the `JobRegistry` while the app is built.
// - pg-boss keeps its own `pg` pool, of JOBS_POOL_MAX connections in the API (logged at start) and
//   JOBS_INSTALL_POOL_MAX in `migrate`; both count against the process's connection budget (platform/db.ts).
import { PgBoss } from 'pg-boss';
import type { Logger } from './logger.ts';
import { schemaName } from './schemas.ts';

export const JOBS_SCHEMA = schemaName('pgboss');
export const JOBS_POOL_MAX = 4;
// The migrate entry point runs a few statements one after the other: one connection `[A]`.
export const JOBS_INSTALL_POOL_MAX = 1;
// Waited for running jobs on stop; kept under the API's 10 s shutdown grace (main.ts).
export const JOBS_STOP_TIMEOUT_MS = 7_000;

// A queue a module owns, with the cron expression that fills it. Names are '<module>.<job>'.
export interface ScheduledQueue {
  readonly name: string;
  // Five-field cron, evaluated in UTC.
  readonly cron: string;
}

export type JobHandler = () => Promise<void>;

// What the app's modules see: they register a handler per queue they declared.
export interface JobRegistry {
  register(queue: string, handler: JobHandler): void;
}

export class JobsError extends Error {
  override name = 'JobsError';
}

const QUEUE_NAME = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_-]*$/;

function validate(queues: readonly ScheduledQueue[]): void {
  const seen = new Set<string>();
  for (const { name } of queues) {
    if (!QUEUE_NAME.test(name)) throw new JobsError(`jobs: "${name}" is not a '<module>.<job>' queue name`);
    if (seen.has(name)) throw new JobsError(`jobs: queue "${name}" is declared twice`);
    seen.add(name);
  }
}

function attachLogs(boss: PgBoss, logger: Logger): void {
  // pg-boss is an EventEmitter: an 'error' without a listener would crash the process.
  boss.on('error', (error) => logger.error({ err: error }, 'jobs: pg-boss error'));
  boss.on('warning', (warning) => logger.warn({ warning }, 'jobs: pg-boss warning'));
}

// Installs or upgrades the pg-boss schema, creates every queue and stores every schedule. Idempotent; run by
// `migrate` only.
export async function installJobs(
  databaseUrl: string,
  queues: readonly ScheduledQueue[],
  logger: Logger,
): Promise<void> {
  validate(queues);
  const boss = new PgBoss({
    connectionString: databaseUrl,
    schema: JOBS_SCHEMA,
    max: JOBS_INSTALL_POOL_MAX,
    migrate: true,
    supervise: false,
    schedule: false,
  });
  attachLogs(boss, logger);
  try {
    await boss.start();
    for (const queue of queues) {
      await boss.createQueue(queue.name, { partition: false });
      await boss.schedule(queue.name, queue.cron, null, { tz: 'UTC' });
      logger.info({ queue: queue.name, cron: queue.cron, tz: 'UTC' }, 'migrate: job queue and schedule ready');
    }
  } finally {
    await boss.stop({ graceful: true, timeout: JOBS_STOP_TIMEOUT_MS });
  }
}

// The API's pg-boss: works on the registered queues and sends the scheduled jobs.
export class Jobs implements JobRegistry {
  readonly #queues: ReadonlyMap<string, ScheduledQueue>;
  readonly #handlers = new Map<string, JobHandler>();
  readonly #logger: Logger;
  readonly #boss: PgBoss;
  #started = false;

  constructor(databaseUrl: string, queues: readonly ScheduledQueue[], logger: Logger) {
    validate(queues);
    this.#queues = new Map(queues.map((queue) => [queue.name, queue]));
    this.#logger = logger;
    this.#boss = new PgBoss({
      connectionString: databaseUrl,
      schema: JOBS_SCHEMA,
      max: JOBS_POOL_MAX,
      migrate: false,
    });
    attachLogs(this.#boss, logger);
  }

  register(queue: string, handler: JobHandler): void {
    if (!this.#queues.has(queue)) throw new JobsError(`jobs: queue "${queue}" is not declared`);
    if (this.#handlers.has(queue)) throw new JobsError(`jobs: queue "${queue}" already has a handler`);
    this.#handlers.set(queue, handler);
  }

  // Starts pg-boss and the workers. Throws a JobsError naming `pnpm db:migrate` when the schema, a queue or a
  // schedule is missing.
  async start(): Promise<void> {
    try {
      await this.#boss.start();
    } catch (error) {
      throw new JobsError(
        `jobs: the pg-boss schema "${JOBS_SCHEMA}" is missing or older than this release needs ` +
          `(${error instanceof Error ? error.message : String(error)}). ` +
          'Run the migrations first: pnpm db:migrate (the migration Job in prod).',
        { cause: error },
      );
    }
    this.#started = true;
    for (const [name, handler] of this.#handlers) {
      const queue = await this.#boss.getQueue(name);
      const schedule = await this.#boss.getSchedule(name);
      if (queue === null || schedule === null) {
        throw new JobsError(
          `jobs: queue "${name}" or its schedule is missing. Run the migrations first: pnpm db:migrate ` +
            '(the migration Job in prod).',
        );
      }
      await this.#boss.work(name, async () => {
        const started = Date.now();
        try {
          await handler();
          this.#logger.info({ queue: name, ms: Date.now() - started }, 'jobs: job done');
        } catch (error) {
          this.#logger.error({ queue: name, err: error }, 'jobs: job failed');
          throw error;
        }
      });
    }
    this.#logger.info(
      { schema: JOBS_SCHEMA, poolMax: JOBS_POOL_MAX, queues: [...this.#handlers.keys()] },
      'jobs: started',
    );
  }

  // Sends one job now, outside its schedule (tests, operators).
  async runNow(queue: string): Promise<void> {
    if (!this.#queues.has(queue)) throw new JobsError(`jobs: queue "${queue}" is not declared`);
    await this.#boss.send(queue, null);
  }

  // Stops the workers, waiting up to a few seconds for running jobs, and closes pg-boss's pool.
  async stop(): Promise<void> {
    if (!this.#started) {
      await this.#boss.stop({ graceful: false, timeout: 1_000 }).catch(() => undefined);
      return;
    }
    this.#started = false;
    await this.#boss.stop({ graceful: true, timeout: JOBS_STOP_TIMEOUT_MS });
    this.#logger.info('jobs: stopped');
  }
}
