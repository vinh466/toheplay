// An invite for the dev form's own database, by the owner's command (identity §4.6). Apart, because the form needs it
// only for the first sign-in of a player, and it brings the API's whole database layer along.
import { createOwnerCommands } from '@toheplay/api/src/modules/identity/index.ts';
import { createDb } from '@toheplay/api/src/platform/db.ts';
import { createLogger } from '@toheplay/api/src/platform/logger.ts';

export async function createInvite(databaseUrl: string, codeKey: string): Promise<string> {
  const logger = createLogger('silent');
  const db = createDb(databaseUrl, logger, { max: 1, idleTimeoutMillis: 1000, statementTimeoutMillis: 10_000 });
  try {
    const owner = createOwnerCommands({ db, logger, codeKey: Buffer.from(codeKey, 'base64url') });
    return (await owner.createInvite({ label: 'dev' })).code;
  } finally {
    await db.destroy();
  }
}
