// Puts the dev form together (packet dev-form, V1 to V5): the shared parts, the worktree's database, its address, and
// what is built for it. Ready means that the hub and the API stand; a game is built when it is asked for.
import { Api, dropDatabase, ensureDatabase } from './api.ts';
import { createDoor } from './door.ts';
import type { Where } from './note.ts';
import { databaseOf, devSettings, hostOf, ownName, repoRoot } from './place.ts';
import type { Port } from './port.ts';
import { readPlayersHeaders } from './prod-headers.ts';
import { shared } from './shared.ts';
import { beginSignIn, ensurePlayer } from './sign-in.ts';
import { Workshop } from './workshop.ts';

/** The person's own player in this worktree's database; the agent's is another one. */
const PERSON = { subject: 'dev-person', username: 'banchoi' };

export interface Form extends Where {
  close(): Promise<void>;
}

/** `isNew`: begins with an empty database. */
export async function startForm(at: Port, isNew: boolean, say: (line: string) => void): Promise<Form> {
  const settings = devSettings();
  const name = ownName();
  const { database, issuer } = await shared(repoRoot, settings);
  const databaseUrl = database(databaseOf(name));
  if (isNew) await dropDatabase(databaseUrl);
  await ensureDatabase(databaseUrl);

  const { server, port } = at;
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
  at.open(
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
