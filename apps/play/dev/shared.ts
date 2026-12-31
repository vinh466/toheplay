// What the dev forms of all worktrees share (packet dev-form, V1): PostgreSQL and the mock sign-in provider, of the
// Compose project `toheplay` that `pnpm stack:up` runs too. Nobody stops them here: another worktree may be at work.
//
// Where they are is asked of Docker, not of `.env`: whoever started them may have had to take other ports.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { run } from './build.ts';

const PROJECT = 'toheplay';
/** Each service with the port it has inside its container. */
export const SERVICES = { postgres: 5432, idp: 8080 } as const;
export type Service = keyof typeof SERVICES;
type Ports = Partial<Record<Service, number>>;

/** Reads lines of `docker ps`, each a service and its published ports, such as `idp 127.0.0.1:7500->8080/tcp`. */
export function publishedPorts(lines: string): Ports {
  const ports: Ports = {};
  for (const line of lines.split('\n')) {
    const [service = '', ...published] = line.split(/[\s,]+/);
    if (!Object.hasOwn(SERVICES, service)) continue;
    const inside = SERVICES[service as Service];
    const found = published.map((one) => /:(\d+)->(\d+)\/tcp$/.exec(one)).find((one) => Number(one?.[2]) === inside);
    if (found) ports[service as Service] = Number(found[1]);
  }
  return ports;
}

function runningPorts(): Ports {
  const { status, stdout, stderr, error } = spawnSync(
    'docker',
    [
      ...['ps', '--filter', `label=com.docker.compose.project=${PROJECT}`],
      ...['--format', '{{.Label "com.docker.compose.service"}} {{.Ports}}'],
    ],
    { encoding: 'utf8' },
  );
  if (error || status !== 0) throw new Error(`dev: this needs Docker: ${error?.message ?? stderr.trim()}`);
  return publishedPorts(stdout);
}

/** The first port from `port` on that nobody on this machine listens on. */
export async function freeFrom(port: number): Promise<number> {
  const isFree = await new Promise<boolean>((done) => {
    const probe = createServer();
    probe.once('error', () => done(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)));
  });
  return isFree ? port : freeFrom(port + 1);
}

async function answers(url: string, within: number): Promise<boolean> {
  const end = Date.now() + within;
  while (Date.now() < end) {
    if (
      await fetch(url).then(
        ({ ok }) => ok,
        () => false,
      )
    )
      return true;
    await new Promise((wait) => setTimeout(wait, 200));
  }
  return false;
}

export interface Shared {
  /** The address of a database on it. */
  database(name: string): string;
  readonly issuer: string;
}

/** Finds the two, and starts what is not up. `settings`: devSettings() of place.ts. */
export async function shared(root: string, settings: Record<string, string | undefined>): Promise<Shared> {
  let ports = runningPorts();
  if (!ports.postgres || !ports.idp) {
    // One that runs keeps its port, or Compose would make its container anew under the feet of the others.
    const postgres = ports.postgres ?? (await freeFrom(Number(settings.TOHE_PG_PORT)));
    const idp = ports.idp ?? (await freeFrom(Number(settings.TOHE_IDP_PORT)));
    console.log(`dev: starting PostgreSQL on ${postgres} and the sign-in provider on ${idp}, for all worktrees`);
    const file = join(root, 'deploy/compose/compose.yaml');
    // `--no-recreate`: another worktree may have started one of them meanwhile, and is at work on it.
    const up = ['up', '--detach', '--wait', '--no-recreate', 'postgres', 'idp'];
    const env = { ...process.env, TOHE_PG_PORT: String(postgres), TOHE_IDP_PORT: String(idp) };
    const failed = await run('docker', ['compose', '-p', PROJECT, '-f', file, ...up], { cwd: root, root, env }).then(
      () => '',
      (error: Error) => error.message,
    );
    ports = runningPorts();
    // Another worktree may have been first: then what counts is that they run.
    if (!ports.postgres || !ports.idp) throw new Error(`dev: they did not start: ${failed}`);
  }
  const issuer = `http://localhost:${ports.idp}/tohe`;
  if (!(await answers(`${issuer}/.well-known/openid-configuration`, 30_000)))
    throw new Error(`dev: the sign-in provider does not answer at ${issuer}`);
  const { postgres } = ports;
  return {
    issuer,
    database: (name) => {
      const url = new URL(settings.DATABASE_URL as string);
      [url.hostname, url.port, url.pathname] = ['127.0.0.1', String(postgres), `/${name}`];
      return url.href;
    },
  };
}
