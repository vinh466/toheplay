// The API of the dev form (packet dev-form, V3): from its sources, as a process of its own, on the worktree's own
// database. A changed one is started beside the old one, which goes only when the new one is ready.
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import pg from 'pg';
import { readable, run } from './build.ts';
import { freeFrom } from './shared.ts';

/** How long it may take to answer that it is ready. */
const READY_MS = 30_000;

/** Makes the database when it is not there yet. */
export async function ensureDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1);
  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).href });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('select 1 from pg_database where datname = $1', [name]);
    // The name is this tool's own (place.ts): letters, digits and `_`.
    if (rowCount === 0) await admin.query(`create database ${name}`);
  } finally {
    await admin.end();
  }
}

/** Removes the database with all its players: `pnpm dev new`. */
export async function dropDatabase(url: string): Promise<void> {
  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).href });
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${new URL(url).pathname.slice(1)} with (force)`);
  } finally {
    await admin.end();
  }
}

/**
 * Runs the API and stops it when this process goes, for whatever reason: it holds our end of its input, which closes
 * with us. The same way as the tests' stack (e2e/stack.ts).
 */
const GUARD = `
import { spawn } from 'node:child_process';
const api = spawn(process.execPath, [process.argv[1]], { stdio: ['ignore', 'inherit', 'inherit'] });
const stop = () => { if (api.exitCode === null) api.kill('SIGTERM'); };
process.stdin.on('close', stop);
process.stdin.resume();
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, stop);
api.on('exit', (code) => process.exit(code ?? 1));
`;

export class Api {
  /** The port of the one that answers. */
  port: number | undefined;
  private child: ChildProcess | undefined;
  private readonly root: string;
  private readonly env: NodeJS.ProcessEnv;

  /** `env`: what the API reads, without its address. */
  constructor(root: string, env: NodeJS.ProcessEnv) {
    this.root = root;
    this.env = env;
  }

  /** Migrates the database and puts a new API in the place of the one that runs. */
  async renew(more: NodeJS.ProcessEnv): Promise<void> {
    const cwd = join(this.root, 'apps/api');
    const env = { ...process.env, LOG_LEVEL: 'error', ...this.env, ...more };
    await run(process.execPath, [join(cwd, 'src/migrate.ts')], { cwd, root: this.root, env });
    // Below the ports the system hands out by itself, which one may take again before the API listens.
    const port = await freeFrom(27_700 + Math.floor(Math.random() * 1000));
    const child = spawn(process.execPath, ['--input-type=module', '-e', GUARD, join(cwd, 'src/main.ts')], {
      cwd,
      env: { ...env, TOHE_API_HOST: '127.0.0.1', TOHE_API_PORT: String(port) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding('utf8').on('data', (piece: string) => {
        if (this.port === port) process.stdout.write(piece);
        else said += piece;
      });
    }
    const end = Date.now() + READY_MS;
    while (!(await isReady(port))) {
      if (child.exitCode === null && Date.now() < end) await new Promise((wait) => setTimeout(wait, 60));
      else {
        child.kill();
        throw new Error(readable(said, this.root) || `the API was not ready within ${READY_MS / 1000} s`);
      }
    }
    const old = this.child;
    [this.child, this.port] = [child, port];
    old?.stdin?.end();
  }

  async close(): Promise<void> {
    const { child } = this;
    if (!child || child.exitCode !== null) return;
    const gone = new Promise((done) => child.once('exit', done));
    child.stdin?.end();
    await gone;
  }
}

const isReady = (port: number): Promise<boolean> =>
  fetch(`http://127.0.0.1:${port}/api/health/ready`).then(
    ({ ok }) => ok,
    () => false,
  );
