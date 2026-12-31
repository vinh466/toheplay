// The game manifest, `game.json`, protocol 1. Spec: docs/architecture/contracts/game-contract.md §3.
import * as z from 'zod/mini';
import { DEFAULT_SAVE_BYTES, MAX_SAVE_BYTES, PROTOCOL_VERSION } from './constants.ts';

/** Kebab-case: lower-case letters and digits in groups joined by single hyphens. */
export const GAME_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Semantic Versioning 2.0.0, the pattern published at https://semver.org (no leading `v`). */
export const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/**
 * A relative path to an HTML file inside the game's folder: segments of letters, digits, `.`, `_` and `-`, joined by
 * `/`. No segment starts with a dot, so `.`, `..` and hidden files are refused, and so are absolute paths, schemes,
 * queries and fragments.
 */
export const ENTRY_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.html$/;

/**
 * A relative path to an image inside the game's folder: the cover (ADR-0013), the poster or the logo. The same segments as `entry`,
 * ending in `.png`, `.jpg`, `.jpeg`, `.webp`, `.avif` or `.svg`.
 */
export const COVER_PATTERN =
  /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.(?:png|jpe?g|webp|avif|svg)$/;

/**
 * A name in `onDemand` (ADR-0019): a relative path to a file inside the game's folder, with the same segments as
 * `entry`. In the file's own name `*` stands for any part of it, so `assets/day-*.mp3` goes on fitting when a build
 * gives the file another hash. In a folder's name it is refused.
 */
export const ON_DEMAND_PATTERN = /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_*-][A-Za-z0-9._*-]*$/;

/** How a game wants the screen held (ADR-0013). `any` lets the device decide. */
export const ORIENTATIONS = ['any', 'portrait', 'landscape'] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

/** How much of the screen a game holds while it runs (ADR-0018): under the hub's `bar`, or the `whole` of it. */
export const SCREENS = ['bar', 'whole'] as const;
export type Screen = (typeof SCREENS)[number];

/** The capabilities protocol 1 knows. A game declares the ones it uses; the hub refuses the others. */
export const CAPABILITIES = ['save'] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** The prefix of a game's host label, `game-<id>` (ADR-0010). */
export const GAME_HOST_PREFIX = 'game-';
/**
 * An id fits a DNS label once prefixed: `game-<id>` is the first label of the game's host (ADR-0010), at most 63
 * characters (RFC 1035 §2.3.4), so an id holds at most 58.
 */
export const MAX_ID_LENGTH = 58;
/** Length limits `[A]`: chosen, not measured. */
export const MAX_VERSION_LENGTH = 64;
export const MAX_TITLE_LENGTH = 80;
/** A hook is one line on a card (v1's voice guide: at most 60 characters). */
export const MAX_HOOK_LENGTH = 60;

export const gameIdSchema = z.string().check(z.maxLength(MAX_ID_LENGTH), z.regex(GAME_ID_PATTERN));
export const gameVersionSchema = z.string().check(z.maxLength(MAX_VERSION_LENGTH), z.regex(SEMVER_PATTERN));
const titleSchema = z.string().check(z.minLength(1), z.maxLength(MAX_TITLE_LENGTH));
const hookSchema = z.string().check(z.minLength(1), z.maxLength(MAX_HOOK_LENGTH));

const capabilitiesSchema = z
  .array(z.enum(CAPABILITIES))
  .check(z.refine((list) => new Set(list).size === list.length, { message: 'capabilities must not repeat' }));

export const manifestSchema = z.strictObject({
  id: gameIdSchema,
  version: gameVersionSchema,
  protocol: z.literal(PROTOCOL_VERSION),
  entry: z.string().check(z.regex(ENTRY_PATTERN)),
  title: z.strictObject({
    vi: titleSchema,
    en: titleSchema,
  }),
  capabilities: capabilitiesSchema,
  orientation: z._default(z.enum(ORIENTATIONS), 'any'),
  screen: z._default(z.enum(SCREENS), 'bar'),
  cover: z.optional(z.string().check(z.regex(COVER_PATTERN))),
  poster: z.optional(z.string().check(z.regex(COVER_PATTERN))),
  logo: z.optional(z.string().check(z.regex(COVER_PATTERN))),
  hook: z.optional(z.strictObject({ vi: hookSchema, en: hookSchema })),
  onDemand: z.optional(z.array(z.string().check(z.regex(ON_DEMAND_PATTERN)))),
  budgets: z._default(
    z.strictObject({
      saveBytes: z._default(z.int().check(z.gte(1), z.lte(MAX_SAVE_BYTES)), DEFAULT_SAVE_BYTES),
    }),
    { saveBytes: DEFAULT_SAVE_BYTES },
  ),
});

/** A manifest as written in `game.json`: optional fields may be left out. */
export type GameManifestInput = z.input<typeof manifestSchema>;
/** A parsed manifest, with defaults applied. */
export type GameManifest = z.output<typeof manifestSchema>;

/** The JSON Schema of `game.json`, as checked in at `schema/game-manifest.schema.json`. */
export function manifestJsonSchema(): Record<string, unknown> {
  return {
    ...z.toJSONSchema(manifestSchema, {
      io: 'input',
      target: 'draft-2020-12',
      // A refinement has no JSON Schema form; say what the uniqueness check means.
      override: (context) => {
        if (context.zodSchema === capabilitiesSchema) context.jsonSchema.uniqueItems = true;
      },
    }),
    title: 'Tò He game manifest (game.json), protocol 1',
  };
}
