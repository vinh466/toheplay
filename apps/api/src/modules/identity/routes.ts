// The identity module's HTTP routes (packet K8b, decision B2), all under /api/identity: the M0 flows of identity spec
// §4.1 to §4.5 and nothing else (T-92). Every state change is a POST; the CSRF and origin checks of §5.3 run for every
// state-changing request of the app, in platform/http.ts.
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { createRouter } from '../../platform/http.ts';
import { CODE_INPUT_MAX_LENGTH, type CodeKind, normaliseCode } from './codes.ts';
import type { IdentityContext, Limited } from './context.ts';
import { TOKEN_PATTERN } from './credential.ts';
import { getMe } from './devices.ts';
import { UUID_V4_PATTERN } from './ids.ts';
import { checkUsername, redeemInvite } from './invites.ts';
import { createLinkCode, redeemLinkCode } from './link-codes.ts';
import { AVATARS } from './names.ts';
import { deleteMe } from './profiles.ts';
import { parseUsername, USERNAME_INPUT_MAX_LENGTH } from './usernames.ts';

const Code = (kind: CodeKind) =>
  z
    .string()
    .max(CODE_INPUT_MAX_LENGTH)
    .openapi({
      description:
        `Crockford base32, ${kind === 'invite' ? 20 : 10} characters; case, dashes and spaces are ignored, and I, L ` +
        'and O are read as 1, 1 and 0. Any other length answers 400 invalid_request and takes no rate point.',
      example: kind === 'invite' ? 'K7M2Q-9XRTB-4HV8N-PZ3WA' : 'K7M2Q-9XRTB',
    });

const Username = z.string().max(USERNAME_INPUT_MAX_LENGTH).openapi({
  description: 'Trimmed, then 3 to 20 characters from A-Z, a-z, 0-9, `_` and `.`; stored and compared in lower case.',
  example: 'mai.anh',
});

const ProfileId = z.string().regex(new RegExp(UUID_V4_PATTERN)).openapi({
  description: 'A UUIDv4 the client generated (crypto.randomUUID()); the redemption keeps it as the profile id.',
  example: '3f1c2a8e-5b7d-4e2f-9a1b-6c8d0e2f4a6b',
});

const Nonce = z.string().regex(new RegExp(TOKEN_PATTERN)).openapi({
  description: '32 random bytes, base64url, drawn by the hub for this redemption; sent only in request bodies.',
});

const Avatar = z.enum(AVATARS).openapi('Avatar');

const Profile = z.object({ profileId: z.uuid(), username: z.string(), avatar: z.string() }).openapi('Profile');

const RedeemInvite = z
  .object({ code: Code('invite'), username: Username, profileId: ProfileId, nonce: Nonce, avatar: Avatar.optional() })
  .openapi('RedeemInvite');

const CheckUsername = z.object({ code: Code('invite'), username: Username }).openapi('CheckUsername');
const UsernameAvailability = z.object({ available: z.boolean() }).openapi('UsernameAvailability');
const DeleteMe = z.object({ username: Username }).openapi('DeleteMe');
const RedeemLinkCode = z.object({ code: Code('link') }).openapi('RedeemLinkCode');
const LinkCode = z
  .object({ code: z.string(), expiresAt: z.iso.datetime() })
  .openapi('LinkCode', { description: 'The code, two groups of 5; shown once.' });
const Empty = z.object({}).openapi('Empty');

const ErrorBody = z.object({ error: z.string() }).openapi('Error');
const TryLater = z.object({ error: z.literal('try_later'), retryAfter: z.number().int() }).openapi('TryLater');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});
const body = <T extends z.ZodType>(schema: T) => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

const forbidden = json(ErrorBody, '`forbidden`: not JSON, wrong Origin, or a cross-site Sec-Fetch-Site.');
const tooLarge = json(ErrorBody, '`too_large`.');
const unavailable = json(ErrorBody, '`unavailable`: the rate-limit store or the database cannot answer.');
const tryLater = json(TryLater, 'A rate limit (identity §6); Retry-After is set. The code was not checked.');

const redeem = createRoute({
  method: 'post',
  path: '/identity/invites/redeem',
  tags: ['identity'],
  summary: 'Redeem an invite: creates the profile with this username on this device and sets __Host-tohe_dev.',
  request: body(RedeemInvite),
  responses: {
    201: json(Profile, 'Created; the device holds the new profile with a new credential.'),
    200: json(Profile, 'A replay of a lost answer (same profile id and nonce, within 10 minutes).'),
    400: json(ErrorBody, '`invalid_request`, or `invalid_or_expired` for a wrong, expired, consumed or revoked code.'),
    403: forbidden,
    409: json(ErrorBody, '`profile_id_taken` (draw a new id) or `username_taken`. The code stays live.'),
    413: tooLarge,
    429: tryLater,
    503: unavailable,
  },
});

const check = createRoute({
  method: 'post',
  path: '/identity/usernames/check',
  tags: ['identity'],
  summary: 'Whether a username is free, for someone holding a live invite. Reserves nothing.',
  request: body(CheckUsername),
  responses: {
    200: json(UsernameAvailability, 'Checked.'),
    400: json(ErrorBody, '`invalid_request`, or `invalid_or_expired` for a code that is not live.'),
    403: forbidden,
    413: tooLarge,
    429: tryLater,
    503: unavailable,
  },
});

const me = createRoute({
  method: 'get',
  path: '/identity/me',
  tags: ['identity'],
  summary: "This device's profile.",
  responses: {
    200: json(Profile, 'The profile this device holds.'),
    404: json(ErrorBody, '`not_found`: no valid device cookie, or the profile is gone.'),
  },
});

const deleteMeRoute = createRoute({
  method: 'post',
  path: '/identity/me/delete',
  tags: ['identity'],
  summary: "Delete this device's profile at once: its id is retired, its devices are removed, the cookie cleared.",
  request: body(DeleteMe),
  responses: {
    204: { description: 'Deleted; __Host-tohe_dev is cleared.' },
    400: json(ErrorBody, "`invalid_request`, or `username_mismatch` when the username is not the profile's."),
    403: forbidden,
    404: json(ErrorBody, '`not_found`: no valid device cookie.'),
    413: tooLarge,
    503: unavailable,
  },
});

const issueLink = createRoute({
  method: 'post',
  path: '/identity/link-codes',
  tags: ['identity'],
  summary: "A link code for this device's profile, live 10 minutes; it replaces the device's previous one.",
  request: body(Empty),
  responses: {
    201: json(LinkCode, 'Created.'),
    403: forbidden,
    404: json(ErrorBody, '`not_found`: no valid device cookie.'),
    413: tooLarge,
    429: json(TryLater, 'Too many link codes for this profile; Retry-After is set.'),
    503: unavailable,
  },
});

const redeemLink = createRoute({
  method: 'post',
  path: '/identity/link-codes/redeem',
  tags: ['identity'],
  summary: "Redeem a link code: this device takes the code's profile, with a new credential.",
  request: body(RedeemLinkCode),
  responses: {
    200: json(Profile, 'Linked; the device holds this profile only.'),
    400: json(ErrorBody, '`invalid_request`, or `invalid_or_expired` for a wrong, expired or consumed code.'),
    403: forbidden,
    413: tooLarge,
    429: tryLater,
    503: unavailable,
  },
});

function limited(c: Context, outcome: Limited) {
  c.header('Retry-After', String(outcome.retryAfterSeconds));
  return { error: 'try_later' as const, retryAfter: outcome.retryAfterSeconds };
}

const invalidRequest = { error: 'invalid_request' } as const;

export function identityRoutes(ctx: IdentityContext): OpenAPIHono {
  return createRouter()
    .openapi(redeem, async (c) => {
      const input = c.req.valid('json');
      const code = normaliseCode(input.code, 'invite');
      const username = parseUsername(input.username);
      if (code === undefined || username === undefined) return c.json(invalidRequest, 400);
      const outcome = await redeemInvite(ctx, c, { ...input, code, username });
      switch (outcome.kind) {
        case 'created':
          return c.json(outcome.profile, 201);
        case 'replayed':
          return c.json(outcome.profile, 200);
        case 'invalid_or_expired':
          return c.json({ error: outcome.kind }, 400);
        case 'profile_id_taken':
        case 'username_taken':
          return c.json({ error: outcome.kind }, 409);
        case 'limited':
          return c.json(limited(c, outcome), 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    })
    .openapi(check, async (c) => {
      const input = c.req.valid('json');
      const code = normaliseCode(input.code, 'invite');
      const username = parseUsername(input.username);
      if (code === undefined || username === undefined) return c.json(invalidRequest, 400);
      const outcome = await checkUsername(ctx, c, { code, username });
      switch (outcome.kind) {
        case 'checked':
          return c.json({ available: outcome.available }, 200);
        case 'invalid_or_expired':
          return c.json({ error: outcome.kind }, 400);
        case 'limited':
          return c.json(limited(c, outcome), 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    })
    .openapi(me, async (c) => {
      const profile = await getMe(ctx, c);
      if (profile === undefined) return c.json({ error: 'not_found' }, 404);
      return c.json(profile, 200);
    })
    .openapi(deleteMeRoute, async (c) => {
      const username = parseUsername(c.req.valid('json').username);
      if (username === undefined) return c.json(invalidRequest, 400);
      const outcome = await deleteMe(ctx, c, username);
      switch (outcome.kind) {
        case 'deleted':
          return c.body(null, 204);
        case 'username_mismatch':
          return c.json({ error: outcome.kind }, 400);
        case 'not_found':
          return c.json({ error: outcome.kind }, 404);
      }
    })
    .openapi(issueLink, async (c) => {
      const outcome = await createLinkCode(ctx, c);
      switch (outcome.kind) {
        case 'created':
          return c.json({ code: outcome.code, expiresAt: outcome.expiresAt.toISOString() }, 201);
        case 'not_found':
          return c.json({ error: outcome.kind }, 404);
        case 'limited':
          return c.json(limited(c, outcome), 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    })
    .openapi(redeemLink, async (c) => {
      const code = normaliseCode(c.req.valid('json').code, 'link');
      if (code === undefined) return c.json(invalidRequest, 400);
      const outcome = await redeemLinkCode(ctx, c, code);
      switch (outcome.kind) {
        case 'linked':
          return c.json(outcome.profile, 200);
        case 'invalid_or_expired':
          return c.json({ error: outcome.kind }, 400);
        case 'limited':
          return c.json(limited(c, outcome), 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    });
}
