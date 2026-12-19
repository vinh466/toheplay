// The local dev stack (ADR-0005): PostgreSQL, the mock sign-in provider (ADR-0012) and Caddy under the Compose
// project `toheplay`. Zero dependencies; runs on Node >= 23.6 (type stripping). See docs/guides/development.md,
// "Local stack".
//
//   node scripts/stack.ts up       start detached, wait until healthy
//   node scripts/stack.ts down     stop and remove the containers, keep the volumes
//   node scripts/stack.ts reset    stop and remove the containers and this project's volumes
//   node scripts/stack.ts logs     follow the logs (extra arguments go to `docker compose logs`, e.g. a service)
//   node scripts/stack.ts ps       list this project's containers
//   node scripts/stack.ts psql     a psql shell in the postgres container (extra arguments go to psql)
//   node scripts/stack.ts ca       copy Caddy's root certificate to .dev/caddy-root.crt
//
// The root .env is loaded when it exists; otherwise the defaults in deploy/compose/compose.yaml apply.
// Never passes --remove-orphans, and never a project name but `toheplay`: Docker on the dev machine is shared.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = 'toheplay';
const COMPOSE_FILE = join(root, 'deploy/compose/compose.yaml');
const CA_SOURCE = 'caddy:/data/caddy/pki/authorities/local/root.crt';
const CA_TARGET = join(root, '.dev/caddy-root.crt');

const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// -p wins over COMPOSE_PROJECT_NAME and the file's `name:`, so a stray variable cannot point this at another project.
function compose(...args: string[]): number {
  const result = spawnSync('docker', ['compose', '-p', PROJECT, '-f', COMPOSE_FILE, ...args], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(`stack: cannot run docker: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

const commands: Record<string, (rest: string[]) => number> = {
  up: () => compose('up', '--detach', '--wait'),
  down: () => compose('down'),
  reset: () => compose('down', '--volumes'),
  logs: (rest) => compose('logs', '--follow', ...rest),
  ps: (rest) => compose('ps', ...rest),
  psql: (rest) => compose('exec', 'postgres', 'psql', '-U', 'toheplay', '-d', 'toheplay', ...rest),
  ca: () => {
    mkdirSync(dirname(CA_TARGET), { recursive: true });
    const status = compose('cp', CA_SOURCE, CA_TARGET);
    if (status === 0) console.log(`stack: Caddy's root certificate is in ${CA_TARGET}`);
    return status;
  },
};

const [name = '', ...rest] = process.argv.slice(2);
const command = commands[name];
if (!command) {
  console.error(`usage: node scripts/stack.ts <${Object.keys(commands).join('|')}> [args]`);
  process.exit(2);
}
process.exit(command(rest));
