// Where the dev form of one worktree lives (packet dev-form, V1 and V2): its name, and from it its host and its
// database, so that several worktrees run side by side and none sees another's players.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

export const repoRoot = resolve(import.meta.dirname, '../../..');
export const DEV_FOLDER = join(repoRoot, '.dev');
/** Says where the running form is, for whoever wants to reach it. Gone when it has stopped. */
export const DEV_FILE = join(DEV_FOLDER, 'dev.json');
/** The port of the last run: a page that is still open somewhere finds the next one. */
export const PORT_FILE = join(DEV_FOLDER, 'dev-port');
export const FIRST_PORT = 7700;

/** What `.dev/dev.json` holds. */
export interface Running {
  readonly pid: number;
  readonly name: string;
  /** The players' origin. */
  readonly play: string;
  /** What a person opens. */
  readonly link: string;
  readonly databaseUrl: string;
}

const LONGEST = 40;

/** A name for a host and a database, from the worktree's folder. */
export function nameOf(folder: string): string {
  const name = basename(folder)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  // `game-<id>.` begins a game's host, and `uat` is the other form's name.
  const free = name === '' || name === 'uat' || name.startsWith('game-') ? `wt-${name}`.replace(/-$/, '') : name;
  if (free.length <= LONGEST) return free;
  // Two long names that begin alike stay two.
  return `${free.slice(0, LONGEST - 7).replace(/-$/, '')}-${createHash('sha256').update(name).digest('hex').slice(0, 6)}`;
}

export const databaseOf = (name: string): string => `tohe_dev_${name.replaceAll('-', '_')}`;
export const hostOf = (name: string, port: number): string => `${name}.toheplay.localhost:${port}`;

/** The name of this worktree; `TOHE_DEV_NAME` where two folders have the same. */
export const ownName = (): string => nameOf(process.env.TOHE_DEV_NAME || repoRoot);

/**
 * The settings of local development: `.env.example`, over it this checkout's own `.env`, over that the shell. The
 * example's key and passwords are public and for this machine only.
 */
export function devSettings(): Record<string, string | undefined> {
  const read = (name: string) => {
    const file = join(repoRoot, name);
    return existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  };
  return { ...read('.env.example'), ...read('.env'), ...process.env };
}

/** The form that runs in this worktree now, or nothing. */
export function readRunning(file = DEV_FILE): Running | undefined {
  try {
    const running = JSON.parse(readFileSync(file, 'utf8')) as Running;
    process.kill(running.pid, 0);
    return running;
  } catch {
    // None was written, or whoever wrote it is gone.
    return undefined;
  }
}
