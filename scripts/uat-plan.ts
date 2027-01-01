// What `pnpm uat` decides before it touches anything (packet uat-stack; ADR-0020): its settings, addresses and keys,
// what the compose file gets, and what it says. Kept apart from scripts/uat.ts, which runs a command when it is loaded.
// Tests: scripts/uat-plan.test.ts.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { gameOrigins, knownGames, type ListedGame } from './games.ts';

/** Where a stack stands. The names of games, and here the mock provider's, sit one level below its host. */
export interface Place {
  /** The local one is this machine's own, with the mock provider; the public one is on the internet (ADR-0021). */
  readonly isPublic: boolean;
  readonly host: string;
  readonly defaultPort: number;
  readonly project: string;
  /** How its commands begin. */
  readonly command: string;
}

export const LOCAL: Place = {
  isPublic: false,
  host: 'uat.toheplay.localhost',
  defaultPort: 7600,
  project: 'toheplay-uat',
  command: 'pnpm uat',
};
export const PUBLIC: Place = {
  isPublic: true,
  host: 'toheplay.io.vn',
  defaultPort: 7610,
  project: 'toheplay-uat-public',
  command: 'pnpm uat public',
};
/** The images built for each commit: deploy/docker/<name>.Dockerfile. */
export const IMAGES = ['api', 'web', 'games'] as const;

export interface Settings {
  readonly place: Place;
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

export function readSettings(env: NodeJS.ProcessEnv, home: string, place: Place = LOCAL): Settings {
  const project = env.TOHE_UAT_PROJECT || place.project;
  // Docker is shared on this machine: no name can point these commands at another project.
  if (!/^toheplay-uat(-[a-z0-9]+)*$/.test(project)) {
    throw new Error('TOHE_UAT_PROJECT is toheplay-uat, or begins with it, such as toheplay-uat-test');
  }
  const port = env.TOHE_UAT_PORT ? Number(env.TOHE_UAT_PORT) : undefined;
  if (port !== undefined && !(Number.isInteger(port) && port >= 1024 && port <= 65535)) {
    throw new Error('TOHE_UAT_PORT is a port from 1024 to 65535');
  }
  return {
    place,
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
  /** The public one's alone: the client at the provider, and the address on which the door listens. */
  readonly clientId?: string;
  readonly listen?: string;
}

export function makeKeys(port: number = LOCAL.defaultPort): Keys {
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
export function keysFor(
  kept: Keys | undefined,
  asked: number | undefined,
  hasData: boolean,
  file: string,
  { command, defaultPort }: Place = LOCAL,
): Keys {
  if (kept) {
    if (asked === undefined || asked === kept.port) return kept;
    throw new Error(
      `this stack stands on port ${kept.port}, and an account belongs to the address it was made on: on ${asked} nobody would ` +
        'be found.\nLeave TOHE_UAT_PORT out, or give every account up first with: ' +
        `${command} reset`,
    );
  }
  if (hasData) {
    throw new Error(
      `the accounts are there, but their keys are not: ${file} is gone.\n` +
        `Put it back; without it nobody can sign in. To begin anew instead: ${command} reset`,
    );
  }
  return makeKeys(asked ?? defaultPort);
}

/** The keys with what the public one shares with prod. Every account hangs on the code key: it never changes by itself. */
export function withShared(
  keys: Keys,
  shared: Pick<Keys, 'codeKey' | 'clientSecret' | 'clientId'>,
  listen: string,
  hasData: boolean,
): Keys {
  if (hasData && keys.codeKey !== shared.codeKey) {
    throw new Error(
      'identity-code-key in Infisical is not the one this stack was made with: with it nobody would find their ' +
        'account again.\nPut the old one back there; nothing was changed',
    );
  }
  return { ...keys, ...shared, listen };
}

/** One commit, ready to run: its images, and what the stack must know of it. */
export interface Release {
  readonly commit: string;
  readonly games: readonly ListedGame[];
  /** What a game's page is served with, as that commit's kit says (packages/game-kit/src/headers.ts). */
  readonly gameHeaders: Readonly<Record<string, string>>;
}

export const playersOrigin = (port: number, { isPublic, host }: Place = LOCAL): string =>
  isPublic ? `https://${host}` : `http://${host}:${port}`;
export const issuer = (port: number, { isPublic, host }: Place = LOCAL): string =>
  isPublic ? 'https://accounts.google.com' : `http://idp.${host}:${port}/tohe`;

/** The variables of deploy/compose/uat.yaml, and for the public one those of uat-public.yaml. */
export function composeVariables(
  project: string,
  release: Release,
  keys: Keys,
  place: Place = LOCAL,
): Record<string, string> {
  const origin = playersOrigin(keys.port, place);
  return {
    UAT_PROJECT: project,
    UAT_COMMIT: release.commit,
    UAT_PORT: String(keys.port),
    UAT_PLAYERS_ORIGIN: origin,
    UAT_ISSUER: issuer(keys.port, place),
    UAT_CLIENT_ID: keys.clientId ?? 'toheplay-uat',
    UAT_KNOWN_GAMES: knownGames(release.games),
    UAT_GAME_ORIGINS: gameOrigins(release.games, origin),
    UAT_CODE_KEY: keys.codeKey,
    UAT_ADMIN_PASSWORD: keys.adminPassword,
    UAT_DATABASE_PASSWORD: keys.databasePassword,
    UAT_CLIENT_SECRET: keys.clientSecret,
    ...(place.isPublic && { UAT_HOST: place.host, UAT_LISTEN: keys.listen ?? '' }),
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
export function takenPort(
  port: number,
  holder: string | undefined,
  isNew: boolean,
  { command }: Place = LOCAL,
): string {
  return [
    `127.0.0.1:${port} is taken by ${holder ? `the container ${holder}` : 'another program'}; nothing was started.`,
    ...(holder ? [] : [`To see which: ss -ltnp 'sport = :${port}'`]),
    isNew
      ? `Stop it and run this again, or give uat another port for good: TOHE_UAT_PORT=${port + 1} ${command} update`
      : 'Stop it and run this again. uat cannot move: its accounts belong to this address.',
  ].join('\n');
}

/** A list of commits, `<hash> <subject>` each, short enough to read. */
export function listed(commits: readonly string[], most = 12): string[] {
  const rest = commits.length - most;
  return [...commits.slice(0, most), ...(rest > 0 ? [`and ${rest} more`] : [])].map((line) => `  ${line}`);
}
