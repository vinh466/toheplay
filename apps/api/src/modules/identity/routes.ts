// The identity module's HTTP routes (packet K8, decision I1), all under /api/identity. The CSRF and origin checks of
// §5.3 run for every state-changing request of the app, in platform/http.ts.
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { createRouter } from '../../platform/http.ts';
import type { DeviceProfiles } from './device-profiles.ts';
import { AVATARS, NAME_INPUT_MAX_LENGTH } from './names.ts';

export const UUID_V4_PATTERN = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$';

const ProfileId = z.string().regex(new RegExp(UUID_V4_PATTERN)).openapi({
  description: 'A UUIDv4 the client generated (crypto.randomUUID()).',
  example: '3f1c2a8e-5b7d-4e2f-9a1b-6c8d0e2f4a6b',
});

const Avatar = z.enum(AVATARS).openapi('Avatar');

const DeviceProfile = z.object({ profileId: z.uuid(), name: z.string(), avatar: z.string() }).openapi('DeviceProfile');

const DeviceProfileList = z.object({ profiles: z.array(DeviceProfile) }).openapi('DeviceProfileList');

const CreateDeviceProfile = z
  .object({
    profileId: ProfileId,
    name: z
      .string()
      .max(NAME_INPUT_MAX_LENGTH)
      .optional()
      .openapi({ description: 'Normalised (NFC, controls stripped, trimmed) to 1–64 code points; empty gets a name.' }),
    avatar: Avatar.optional(),
  })
  .openapi('CreateDeviceProfile');

const ErrorBody = z.object({ error: z.string() }).openapi('Error');
const TryLater = z.object({ error: z.literal('try_later'), retryAfter: z.number().int() }).openapi('TryLater');

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

const create = createRoute({
  method: 'post',
  path: '/identity/device-profiles',
  tags: ['identity'],
  summary: 'Create a device profile with the id the client generated; creates the device and its cookie if needed.',
  request: { body: { required: true, content: { 'application/json': { schema: CreateDeviceProfile } } } },
  responses: {
    201: json(DeviceProfile, 'Created. Sets __Host-tohe_dev when the request had no valid device cookie.'),
    200: json(DeviceProfile, 'A replay from the same device: the profile as stored.'),
    400: json(ErrorBody, '`invalid_request`, `invalid_name` or `name_refused`.'),
    403: json(ErrorBody, '`forbidden`: not JSON, wrong Origin, or a cross-site Sec-Fetch-Site.'),
    409: json(ErrorBody, '`profile_id_taken` (owned elsewhere or retired) or `device_full` (5 profiles).'),
    413: json(ErrorBody, '`too_large`.'),
    429: json(TryLater, 'Too many devices from this address, or profile changes on this device; Retry-After is set.'),
    503: json(ErrorBody, '`unavailable`: the rate-limit store cannot be reached.'),
  },
});

const list = createRoute({
  method: 'get',
  path: '/identity/device-profiles',
  tags: ['identity'],
  summary: "This device's profiles; empty without a valid device cookie (no device is created).",
  responses: { 200: json(DeviceProfileList, 'The profiles of this device, oldest first.') },
});

const remove = createRoute({
  method: 'post',
  path: '/identity/device-profiles/{profileId}/delete',
  tags: ['identity'],
  summary: 'Delete a profile of this device at once; its id is retired.',
  request: {
    params: z.object({
      profileId: z
        .string()
        .regex(new RegExp(UUID_V4_PATTERN))
        .openapi({ param: { name: 'profileId', in: 'path' }, description: 'A UUIDv4.' }),
    }),
    body: { required: true, content: { 'application/json': { schema: z.object({}).openapi('Empty') } } },
  },
  responses: {
    204: { description: 'Deleted.' },
    400: json(ErrorBody, '`invalid_request`: the profile id is not a UUIDv4.'),
    403: json(ErrorBody, '`forbidden`.'),
    404: json(ErrorBody, '`not_found`: no such profile on this device.'),
    413: json(ErrorBody, '`too_large`.'),
    429: json(TryLater, 'Too many profile changes on this device; Retry-After is set.'),
    503: json(ErrorBody, '`unavailable`: the rate-limit store cannot be reached.'),
  },
});

export function identityRoutes(profiles: DeviceProfiles): OpenAPIHono {
  return createRouter()
    .openapi(create, async (c) => {
      const body = c.req.valid('json');
      const outcome = await profiles.create(c, body);
      switch (outcome.kind) {
        case 'created':
          return c.json(outcome.profile, 201);
        case 'replayed':
          return c.json(outcome.profile, 200);
        case 'invalid_name':
        case 'name_refused':
          return c.json({ error: outcome.kind }, 400);
        case 'profile_id_taken':
        case 'device_full':
          return c.json({ error: outcome.kind }, 409);
        case 'limited':
          c.header('Retry-After', String(outcome.retryAfterSeconds));
          return c.json({ error: 'try_later' as const, retryAfter: outcome.retryAfterSeconds }, 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    })
    .openapi(list, async (c) => c.json({ profiles: await profiles.list(c) }, 200))
    .openapi(remove, async (c) => {
      const outcome = await profiles.delete(c, c.req.valid('param').profileId);
      switch (outcome.kind) {
        case 'deleted':
          return c.body(null, 204);
        case 'not_found':
          return c.json({ error: 'not_found' }, 404);
        case 'limited':
          c.header('Retry-After', String(outcome.retryAfterSeconds));
          return c.json({ error: 'try_later' as const, retryAfter: outcome.retryAfterSeconds }, 429);
        case 'unavailable':
          return c.json({ error: 'unavailable' }, 503);
      }
    });
}
