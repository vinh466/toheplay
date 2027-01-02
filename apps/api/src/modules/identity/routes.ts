// The identity module's HTTP routes (packets K8b and identity-oidc), all under /api/identity: the flows of identity
// spec §4.1 to §4.5 and nothing else (T-92). Every state change is a POST; the CSRF and origin checks of §5.3 run for every
// state-changing request of the app, in platform/http.ts.
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { clearHostCookie, createRouter } from '../../platform/http.ts';
import { CODE_INPUT_MAX_LENGTH, normaliseCode } from './codes.ts';
import type { IdentityContext, Limited } from './context.ts';
import { getMe } from './devices.ts';
import { checkUsername, createInvite, INVITE_MAX_USES } from './invites.ts';
import { AVATARS } from './names.ts';
import { deleteMe } from './profiles.ts';
import {
  finishSignIn,
  type InviteInput,
  SIGNIN_COOKIE,
  SIGNIN_QUERY_MAX_LENGTH,
  signOut,
  startSignIn,
} from './sign-in.ts';
import { parseUsername, USERNAME_INPUT_MAX_LENGTH } from './usernames.ts';

const Code = z
  .string()
  .max(CODE_INPUT_MAX_LENGTH)
  .openapi({
    description:
      'An invite code: Crockford base32, 20 characters; case, dashes and spaces are ignored, and I, L and O are read ' +
      'as 1, 1 and 0. Any other length answers 400 invalid_request and takes no rate point.',
    example: 'K7M2Q-9XRTB-4HV8N-PZ3WA',
  });

const Username = z.string().max(USERNAME_INPUT_MAX_LENGTH).openapi({
  description: 'Trimmed, then 3 to 20 characters from A-Z, a-z, 0-9, `_` and `.`; stored and compared in lower case.',
  example: 'mai.anh',
});

const Avatar = z.enum(AVATARS).openapi('Avatar');

const Profile = z.object({ profileId: z.uuid(), username: z.string(), avatar: z.string() }).openapi('Profile');

// Written out: an `extend` becomes an `allOf`, which the client's generator does not read.
const Me = z
  .object({
    profileId: z.uuid(),
    username: z.string(),
    avatar: z.string(),
    canInvite: z.boolean().openapi({ description: 'Whether this player may make invites (ADR-0022).' }),
  })
  .openapi('Me');

const Invite = z
  .object({ code: z.string(), expiresAt: z.iso.datetime(), uses: z.int() })
  .openapi('Invite', { description: 'For `uses` new people. The code is shown this once; only its MAC is stored.' });

const NewInvite = z
  .object({
    uses: z
      .int()
      .min(1)
      .max(INVITE_MAX_USES)
      .optional()
      .openapi({ description: 'How many new people it lets in (ADR-0025); without it, one.' }),
  })
  .openapi('NewInvite');

const SignInStarted = z
  .object({ url: z.url() })
  .openapi('SignInStarted', { description: "The provider's authorization URL; the hub sets `location` to it." });

const FinishSignIn = z
  .object({
    query: z.string().max(SIGNIN_QUERY_MAX_LENGTH).openapi({
      description: "The query string of the provider's redirect to /play/auth, as the hub received it, without `?`.",
      example: 'code=4%2F0AbC&state=Xy7',
    }),
    invite: z
      .object({ code: Code, username: Username, avatar: Avatar.optional() })
      .optional()
      .openapi({ description: 'Only for an account that holds no profile yet: the invite and the chosen username.' }),
  })
  .openapi('FinishSignIn');

const SignedIn = z
  .object({ profileId: z.uuid(), username: z.string(), avatar: z.string(), created: z.boolean() })
  .openapi('SignedIn');

const CheckUsername = z.object({ code: Code, username: Username }).openapi('CheckUsername');
const UsernameAvailability = z.object({ available: z.boolean() }).openapi('UsernameAvailability');
const DeleteMe = z.object({ username: Username }).openapi('DeleteMe');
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

const start = createRoute({
  method: 'post',
  path: '/identity/sign-in/start',
  tags: ['identity'],
  summary: "Start a sign-in: sets __Host-tohe_signin (state, nonce, PKCE verifier) and answers the provider's URL.",
  request: body(Empty),
  responses: {
    200: json(SignInStarted, 'Started.'),
    403: forbidden,
    413: tooLarge,
    503: json(ErrorBody, '`unavailable`: the provider cannot be reached.'),
  },
});

const finish = createRoute({
  method: 'post',
  path: '/identity/sign-in/finish',
  tags: ['identity'],
  summary:
    "Finish a sign-in with the provider's redirect: the device takes the account's profile, or a new one made with " +
    'the invite, with a new __Host-tohe_dev. Always clears __Host-tohe_signin.',
  request: body(FinishSignIn),
  responses: {
    200: json(SignedIn, "Signed in to the account's profile (`created: false`)."),
    201: json(SignedIn, 'A new profile bound to the account, made with the invite (`created: true`).'),
    400: json(
      ErrorBody,
      '`invalid_request`; `sign_in_failed` (no sign-in cookie, another state, a refused code or ID token); ' +
        '`no_profile` (the account holds no profile and no invite came); `invalid_or_expired` (the invite).',
    ),
    403: forbidden,
    409: json(ErrorBody, '`username_taken`; the invite stays live, and the next try needs a new sign-in.'),
    413: tooLarge,
    429: tryLater,
    503: json(ErrorBody, '`unavailable`: the provider, the rate-limit store or the database cannot answer.'),
  },
});

const signOutRoute = createRoute({
  method: 'post',
  path: '/identity/me/sign-out',
  tags: ['identity'],
  summary: 'Sign this device out: its device row is deleted and __Host-tohe_dev cleared. The profile stays.',
  request: body(Empty),
  responses: {
    204: { description: 'Signed out (also without a valid device).' },
    403: forbidden,
    413: tooLarge,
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
    200: json(Me, 'The profile this device holds.'),
    404: json(ErrorBody, '`not_found`: no valid device cookie, or the profile is gone.'),
  },
});

const inviteRoute = createRoute({
  method: 'post',
  path: '/identity/invites',
  tags: ['identity'],
  summary: 'Make an invite for one or more new people, by a player the owner let invite (ADR-0022, ADR-0025).',
  request: body(NewInvite),
  responses: {
    201: json(Invite, 'Made.'),
    400: json(ErrorBody, '`invalid_request`.'),
    403: json(ErrorBody, '`not_allowed`: this player may not invite; or `forbidden`, as on every POST.'),
    404: json(ErrorBody, '`not_found`: no valid device cookie.'),
    413: tooLarge,
    429: tryLater,
    503: unavailable,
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

function limited(c: Context, outcome: Limited) {
  c.header('Retry-After', String(outcome.retryAfterSeconds));
  return { error: 'try_later' as const, retryAfter: outcome.retryAfterSeconds };
}

const invalidRequest = { error: 'invalid_request' } as const;

// A finish refused before finishSignIn runs still clears the sign-in cookie (§4.1, finish, step 1).
function clearSignInCookie(c: Context) {
  clearHostCookie(c, SIGNIN_COOKIE);
}

export function identityRoutes(ctx: IdentityContext): OpenAPIHono {
  return createRouter()
    .openapi(start, async (c) => {
      const outcome = await startSignIn(ctx, c);
      if (outcome.kind === 'unavailable') return c.json({ error: 'unavailable' }, 503);
      return c.json({ url: outcome.url }, 200);
    })
    .openapi(finish, async (c) => {
      const input = c.req.valid('json');
      let invite: InviteInput | undefined;
      if (input.invite !== undefined) {
        const code = normaliseCode(input.invite.code, 'invite');
        const username = parseUsername(input.invite.username);
        if (code === undefined || username === undefined) {
          clearSignInCookie(c);
          return c.json(invalidRequest, 400);
        }
        invite = { code, username, avatar: input.invite.avatar };
      }
      const outcome = await finishSignIn(ctx, c, { query: input.query, invite });
      switch (outcome.kind) {
        case 'signed_in':
          return c.json({ ...outcome.profile, created: outcome.created }, outcome.created ? 201 : 200);
        case 'sign_in_failed':
        case 'no_profile':
        case 'invalid_or_expired':
          return c.json({ error: outcome.kind }, 400);
        case 'username_taken':
          return c.json({ error: outcome.kind }, 409);
        case 'limited':
          return c.json(limited(c, outcome), 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    })
    .openapi(signOutRoute, async (c) => {
      await signOut(ctx, c);
      return c.body(null, 204);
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
    .openapi(inviteRoute, async (c) => {
      const outcome = await createInvite(ctx, c, c.req.valid('json').uses ?? 1);
      switch (outcome.kind) {
        case 'created':
          return c.json(
            {
              code: outcome.invite.code,
              expiresAt: outcome.invite.expiresAt.toISOString(),
              uses: outcome.invite.uses,
            },
            201,
          );
        case 'not_allowed':
          return c.json({ error: outcome.kind }, 403);
        case 'not_found':
          return c.json({ error: outcome.kind }, 404);
        case 'limited':
          return c.json(limited(c, outcome), 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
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
    });
}
