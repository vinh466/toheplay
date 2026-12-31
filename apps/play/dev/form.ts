// Puts the dev form together (packet dev-form, V1 to V5): the shared parts, the worktree's database, its address, and
// what is built for it. Ready means that the hub and the API stand; a game is built when it is asked for.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname } from 'node:path';
import { Api, dropDatabase, ensureDatabase } from './api.ts';
import { createDoor } from './door.ts';
import { databaseOf, devSettings, FIRST_PORT, hostOf, ownName, PORT_FILE, repoRoot } from './place.ts';
import { readPlayersHeaders } from './prod-headers.ts';
import { shared } from './shared.ts';
import { beginSignIn, ensurePlayer } from './sign-in.ts';
import { Workshop } from './workshop.ts';

/** The person's own player in this worktree's database; the agent's is another one. */
const PERSON = { subject: 'dev-person', username: 'banchoi' };

export interface Form {
  readonly name: string;
  readonly play: string;
  /** What a person opens: it signs them in. */
  readonly link: string;
  readonly databaseUrl: string;
  close(): Promise<void>;
}

/**
 * The last port again, so that a page that is still open finds this run too; else the first free one. Listening is what
 * takes it: two forms that start at once never get the same.
 */
async function takePort(server: Server): Promise<number> {
  let last = Number.NaN;
  try {
    last = Number(readFileSync(PORT_FILE, 'utf8'));
  } catch {
    // The first run in this worktree.
  }
  for (const port of [last, ...Array.from({ length: 100 }, (_, i) => FIRST_PORT + i)]) {
    if (!Number.isInteger(port)) continue;
    const isTaken = await new Promise<boolean>((done, fail) => {
      const failed = (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? done(false) : fail(error));
      server.once('error', failed);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', failed);
        done(true);
      });
    });
    if (!isTaken) continue;
    mkdirSync(dirname(PORT_FILE), { recursive: true });
    writeFileSync(PORT_FILE, `${port}\n`);
    return port;
  }
  throw new Error(`dev: no free port from ${FIRST_PORT} on`);
}

/** `isNew`: begins with an empty database. */
export async function startForm(isNew: boolean, say: (line: string) => void): Promise<Form> {
  const settings = devSettings();
  const name = ownName();
  const { database, issuer } = await shared(repoRoot, settings);
  const databaseUrl = database(databaseOf(name));
  if (isNew) await dropDatabase(databaseUrl);
  await ensureDatabase(databaseUrl);

  const server = createServer();
  const port = await takePort(server);
  const host = hostOf(name, port);
  const play = `http://${host}`;
  const { TOHE_OIDC_CLIENT_ID, TOHE_OIDC_CLIENT_SECRET, TOHE_IDENTITY_CODE_KEY } = settings;
  const api = new Api(repoRoot, {
    ...{ DATABASE_URL: databaseUrl, TOHE_PLAYERS_ORIGIN: play, TOHE_OIDC_ISSUER: issuer },
    ...{ TOHE_OIDC_CLIENT_ID, TOHE_OIDC_CLIENT_SECRET, TOHE_IDENTITY_CODE_KEY },
  });
  const work = new Workshop(repoRoot, api, ({ id, error }, ms) =>
    say(error ? `${id} is broken; the last good one goes on\n${error}` : `${id} built in ${Math.round(ms)} ms`),
  );
  const invite = async () => {
    const { createInvite } = await import('./invite.ts');
    return createInvite(databaseUrl, TOHE_IDENTITY_CODE_KEY as string);
  };
  let person: Promise<void> | undefined;
  server.on(
    'request',
    createDoor({
      host,
      work,
      headers: (origins) => readPlayersHeaders(repoRoot, origins),
      invite,
      enter: async () => {
        person ??= ensurePlayer(play, PERSON, invite);
        await person.catch((error: unknown) => {
          // The next one who comes tries again.
          person = undefined;
          throw error;
        });
        return beginSignIn(play, PERSON.subject);
      },
    }),
  );
  // Broken sources are no reason not to start: whoever opens the page reads what is wrong.
  await work.fresh(work.hub, work.api);
  return {
    ...{ name, play, databaseUrl, link: `http://localhost:${port}/` },
    close: async () => {
      server.closeAllConnections();
      await Promise.all([new Promise((closed) => server.close(closed)), api.close()]);
    },
  };
}
