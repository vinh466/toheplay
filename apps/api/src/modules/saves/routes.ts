// The saves module's HTTP routes (packet K11, V3, V4 and V6), all under /api/saves. Spec:
// docs/architecture/contracts/save-sync.md. Every route acts as a profile, so every one goes through identity's
// resolver first. The CSRF and origin checks of identity §5.3, and the body limit this module raises
// (SAVES_BODY_LIMIT_BYTES), run for every request of the app in platform/http.ts.
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { inspectSaveData, type JsonValue } from '@toheplay/contract';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { KnownGame } from '../../platform/config.ts';
import { createRouter } from '../../platform/http.ts';
import type { Logger } from '../../platform/logger.ts';
import { type IdentityModule, PROFILE_ID_PATTERN } from '../identity/index.ts';
import type { SaveStore, SaveSummary } from './store.ts';

// What the saves module needs from identity: the resolver and the save-push limit, both from its public entry.
export type SavesIdentity = Pick<IdentityModule, 'resolveProfile' | 'limitSavePush'>;

// Set by the push route's middleware, which runs before the body is parsed.
export interface SavesEnv {
  Variables: { push: { readonly profileId: string; readonly game: KnownGame } };
}

const ProfileIdParam = z
  .string()
  .regex(new RegExp(PROFILE_ID_PATTERN))
  .openapi({
    param: { name: 'profileId', in: 'path' },
    description: 'A profile of this device (a UUIDv4); a profile of another device answers 404.',
  });

const GameIdParam = z
  .string()
  .openapi({ param: { name: 'gameId', in: 'path' }, description: "The game's manifest id.", example: 'hello' });

const Revision = z.number().int().min(1).openapi({ description: 'Starts at 1; each stored push adds 1.' });
const Timestamp = z.string().openapi({ format: 'date-time' });
const SaveData = z.unknown().openapi({
  description:
    'Any JSON value but null, within the game budget, at most 64 levels deep, with no own __proto__ key ' +
    '(Game Contract §8).',
});

const SaveSummarySchema = z
  .object({ gameId: z.string(), revision: Revision, updatedAt: Timestamp, bytes: z.number().int() })
  .openapi('SaveSummary');
const SaveList = z.object({ saves: z.array(SaveSummarySchema) }).openapi('SaveList');
const Save = z
  .object({ gameId: z.string(), revision: Revision, updatedAt: Timestamp, bytes: z.number().int(), data: SaveData })
  .openapi('Save');

const PushSave = z
  .object({
    baseRevision: Revision.max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .openapi({ description: 'The server revision this save descends from; null for the first save.' }),
    data: SaveData,
  })
  .openapi('PushSave');
const Pushed = z.object({ revision: Revision, updatedAt: Timestamp }).openapi('SavePushed');
const Conflict = z
  .object({ error: z.literal('conflict'), revision: Revision.nullable(), updatedAt: Timestamp.nullable() })
  .openapi('SaveConflict', { description: 'The current revision, or nulls when the server has no save.' });

const ErrorBody = z.object({ error: z.string() }).openapi('Error');
const TryLater = z.object({ error: z.literal('try_later'), retryAfter: z.number().int() }).openapi('TryLater');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const notFound404 = json(ErrorBody, '`not_found`: the profile is not this device’s (or there is no such save).');

const list = createRoute({
  method: 'get',
  path: '/saves/{profileId}',
  tags: ['saves'],
  summary: "A profile's saves, without their data: what to pull.",
  request: { params: z.object({ profileId: ProfileIdParam }) },
  responses: {
    200: json(SaveList, 'Every save of the profile, by game id.'),
    400: json(ErrorBody, '`invalid_request`: the profile id is not a UUIDv4.'),
    404: notFound404,
  },
});

const read = createRoute({
  method: 'get',
  path: '/saves/{profileId}/{gameId}',
  tags: ['saves'],
  summary: 'One save, with its data.',
  request: { params: z.object({ profileId: ProfileIdParam, gameId: GameIdParam }) },
  responses: {
    200: json(Save, 'The save as stored.'),
    400: json(ErrorBody, '`invalid_request`: the profile id is not a UUIDv4.'),
    404: notFound404,
  },
});

const push = createRoute({
  method: 'post',
  path: '/saves/{profileId}/{gameId}',
  tags: ['saves'],
  summary: 'Store a save on top of baseRevision (compare-and-set).',
  request: {
    params: z.object({ profileId: ProfileIdParam, gameId: GameIdParam }),
    body: { required: true, content: { 'application/json': { schema: PushSave } } },
  },
  responses: {
    200: json(Pushed, 'Stored: the new revision; or the data equals the stored save: its revision, nothing stored.'),
    400: json(ErrorBody, '`invalid_request` (the body’s shape) or `invalid_save` (the data, Game Contract §8).'),
    403: json(ErrorBody, '`forbidden`: not JSON, wrong Origin, or a cross-site Sec-Fetch-Site.'),
    404: json(ErrorBody, '`not_found`: the profile is not this device’s, or the game is not known.'),
    409: json(Conflict, '`conflict`: baseRevision is not the current revision, and the data differs.'),
    411: json(ErrorBody, '`length_required`: no Content-Length (a chunked body); nothing was read.'),
    413: json(ErrorBody, '`too_large`: over the game’s save budget, or a body over 1 MiB + 4 KiB.'),
    429: json(TryLater, 'Too many pushes for this profile; Retry-After is set.'),
    503: json(ErrorBody, '`unavailable`: the rate-limit store cannot be reached, or the database timed out.'),
  },
});

function notFound(): HTTPException {
  return new HTTPException(404, { message: 'not_found' });
}

function summary(save: SaveSummary) {
  return {
    gameId: save.gameId,
    revision: save.revision,
    updatedAt: save.updatedAt.toISOString(),
    bytes: save.bytes,
  };
}

export interface SavesRoutesDependencies {
  readonly store: SaveStore;
  // Called through this object on every request, never destructured.
  readonly identity: SavesIdentity;
  readonly knownGames: ReadonlyMap<string, KnownGame>;
  readonly logger: Logger;
}

export function savesRoutes(deps: SavesRoutesDependencies): OpenAPIHono<SavesEnv> {
  const { store, knownGames, logger } = deps;

  // The push's checks that need no body, in order, before the body is parsed: the resolver (404), a known game (404),
  // then one point of the push limit (429; 503 when the store is unreachable, failing closed). A client that may not
  // push never makes the server parse up to 1 MiB.
  async function admitPush(c: Context<SavesEnv>, next: () => Promise<void>) {
    const resolved = await deps.identity.resolveProfile(c, c.req.param('profileId') ?? '');
    const game = knownGames.get(c.req.param('gameId') ?? '');
    if (game === undefined) throw notFound();
    const limit = await deps.identity.limitSavePush(resolved.profileId);
    if (limit.kind === 'limited') {
      c.header('Retry-After', String(limit.retryAfterSeconds));
      return c.json({ error: 'try_later' as const, retryAfter: limit.retryAfterSeconds }, 429);
    }
    if (limit.kind === 'unavailable') {
      logger.error({ err: limit.error }, 'saves: rate-limit store unreachable, refusing a push');
      return c.json({ error: 'unavailable' }, 503);
    }
    c.set('push', { profileId: resolved.profileId, game });
    await next();
  }

  return createRouter<SavesEnv>()
    .openapi(list, async (c) => {
      const { profileId } = await deps.identity.resolveProfile(c, c.req.valid('param').profileId);
      const saves = await store.list(profileId);
      return c.json({ saves: saves.map(summary) }, 200);
    })
    .openapi(read, async (c) => {
      const params = c.req.valid('param');
      const { profileId } = await deps.identity.resolveProfile(c, params.profileId);
      const save = await store.get(profileId, params.gameId);
      if (save === undefined) throw notFound();
      // The stored text is JSON.stringify output; parsing it gives back the pushed value, code unit for code unit.
      return c.json({ ...summary(save), data: JSON.parse(save.text) as JsonValue }, 200);
    })
    .openapi({ ...push, middleware: admitPush }, async (c) => {
      const { profileId, game } = c.var.push;
      const { baseRevision, data } = c.req.valid('json');
      const problem = inspectSaveData(data, game.saveBytes);
      if (problem === 'too-large') return c.json({ error: 'too_large' }, 413);
      if (problem !== undefined) return c.json({ error: 'invalid_save' }, 400);
      const text = JSON.stringify(data);
      const outcome = await store.push({
        profileId,
        gameId: game.id,
        baseRevision,
        text,
        bytes: Buffer.byteLength(text, 'utf8'),
      });
      switch (outcome.kind) {
        case 'stored':
        case 'unchanged':
          return c.json({ revision: outcome.revision, updatedAt: outcome.updatedAt.toISOString() }, 200);
        case 'conflict':
          return c.json(
            {
              error: 'conflict' as const,
              revision: outcome.revision,
              updatedAt: outcome.updatedAt?.toISOString() ?? null,
            },
            409,
          );
        case 'profile_deleted':
          return c.json({ error: 'not_found' }, 404);
      }
    });
}
