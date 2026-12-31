// What `pnpm uat` decides before it touches anything (packet uat-stack; ADR-0020): its settings, addresses and keys,
// what the compose file gets, and what it says. Kept apart from scripts/uat.ts, which runs a command when it is loaded.
// Tests: scripts/uat-plan.test.ts.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { gameOrigins, knownGames, type ListedGame } from './games.ts';

/** The players' host; the provider and each game sit one level below it. */
export const HOST = 'uat.toheplay.localhost';
const DEFAULT_PORT = 7600;
/** The images built for each commit: deploy/docker/<name>.Dockerfile. */
export const IMAGES = ['api', 'web', 'games'] as const;

export interface Settings {
  /** The Compose project; every container, volume, network and image has its name. */
  readonly project: string;
  /** What `update` brings. Another than origin/main is for trying this script, and for the way back. */
  readonly ref: string;
  /** Asked for with TOHE_UAT_PORT. */
  readonly port: number | undefined;
  /**
   * Its keys and releases. One place for the machine, not one for each checkout: the stack is the machine's, and a
   * second set of keys would lose every account.
   */
  readonly folder: string;
}

export function readSettings(env: NodeJS.ProcessEnv, home: string): Settings {
  const project = env.TOHE_UAT_PROJECT || 'toheplay-uat';
  // Docker is shared on this machine: no name can point these commands at another project.
  if (!/^toheplay-uat(-[a-z0-9]+)*$/.test(project)) {
    throw new Error('TOHE_UAT_PROJECT is toheplay-uat, or begins with it, such as toheplay-uat-test');
  }
  const port = env.TOHE_UAT_PORT ? Number(env.TOHE_UAT_PORT) : undefined;
  if (port !== undefined && !(Number.isInteger(port) && port >= 1024 && port <= 65535)) {
    throw new Error('TOHE_UAT_PORT is a port from 1024 to 65535');
  }
  return {
    project,
    ref: env.TOHE_UAT_REF || 'origin/main',
    port,
    folder: join(env.XDG_STATE_HOME || join(home, '.local/state'), project),
  };
}

/** What belongs to the data and stays as long as it does. An account is found by the code key and the address. */
export interface Keys {
  readonly port: number;
  readonly codeKey: string;
  readonly adminPassword: string;
  readonly databasePassword: string;
  readonly clientSecret: string;
}

export function makeKeys(port: number = DEFAULT_PORT): Keys {
  const secret = () => randomBytes(24).toString('hex');
  return {
    port,
    codeKey: randomBytes(32).toString('base64url'),
    adminPassword: secret(),
    databasePassword: secret(),
    clientSecret: secret(),
  };
}

/** The keys to go on with, or new ones for a stack without data. */
export function keysFor(kept: Keys | undefined, asked: number | undefined, hasData: boolean, file: string): Keys {
  if (kept) {
    if (asked === undefined || asked === kept.port) return kept;
    throw new Error(
      `this stack stands on port ${kept.port}, and an account belongs to the address it was made on: on ${asked} nobody would ` +
        'be found.\nLeave TOHE_UAT_PORT out, or give every account up first with: pnpm uat reset',
    );
  }
  if (hasData) {
    throw new Error(
      `the accounts are there, but their keys are not: ${file} is gone.\n` +
        'Put it back; without it nobody can sign in. To begin anew instead: pnpm uat reset',
    );
  }
  return makeKeys(asked);
}

/** One commit, ready to run: its images, and what the stack must know of it. */
export interface Release {
  readonly commit: string;
  readonly games: readonly ListedGame[];
  /** What a game's page is served with, as that commit's kit says (packages/game-kit/src/headers.ts). */
  readonly gameHeaders: Readonly<Record<string, string>>;
}

export const playersOrigin = (port: number): string => `http://${HOST}:${port}`;
export const issuer = (port: number): string => `http://idp.${HOST}:${port}/tohe`;

/** The variables of deploy/compose/uat.yaml. */
export function composeVariables(project: string, release: Release, keys: Keys): Record<string, string> {
  return {
    UAT_PROJECT: project,
    UAT_COMMIT: release.commit,
    UAT_PORT: String(keys.port),
    UAT_PLAYERS_ORIGIN: playersOrigin(keys.port),
    UAT_ISSUER: issuer(keys.port),
    UAT_KNOWN_GAMES: knownGames(release.games),
    UAT_GAME_ORIGINS: gameOrigins(release.games, playersOrigin(keys.port)),
    UAT_CODE_KEY: keys.codeKey,
    UAT_ADMIN_PASSWORD: keys.adminPassword,
    UAT_DATABASE_PASSWORD: keys.databasePassword,
    UAT_CLIENT_SECRET: keys.clientSecret,
  };
}

/** What runs, and the one before it: the way back. */
export interface Installed {
  readonly current: string;
  readonly previous: string | undefined;
}

export function installed(before: Installed | undefined, commit: string): Installed {
  if (before?.current === commit) return before;
  return { current: commit, previous: before?.current };
}

/** Of `present` images (`<repository>:<commit>`), those of no commit in `keep`. */
export function imagesToForget(present: readonly string[], keep: readonly (string | undefined)[]): string[] {
  return present.filter((image) => !keep.includes(image.slice(image.lastIndexOf(':') + 1)));
}

/** What to do about a port somebody else holds. `isNew`: no account belongs to the address yet. */
export function takenPort(port: number, holder: string | undefined, isNew: boolean): string {
  return [
    `127.0.0.1:${port} is taken by ${holder ? `the container ${holder}` : 'another program'}; nothing was started.`,
    ...(holder ? [] : [`To see which: ss -ltnp 'sport = :${port}'`]),
    isNew
      ? `Stop it and run this again, or give uat another port for good: TOHE_UAT_PORT=${port + 1} pnpm uat update`
      : 'Stop it and run this again. uat cannot move: its accounts belong to this address.',
  ].join('\n');
}

/** A list of commits, `<hash> <subject>` each, short enough to read. */
export function listed(commits: readonly string[], most = 12): string[] {
  const rest = commits.length - most;
  return [...commits.slice(0, most), ...(rest > 0 ? [`and ${rest} more`] : [])].map((line) => `  ${line}`);
}
