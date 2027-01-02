// The postMessage protocol, protocol 1. Spec: docs/architecture/contracts/game-contract.md §4.
//
// Two sets of schemas (§4.1, §10):
// - readers (`gameMessageSchema`, `hubMessageSchema`, …) are tolerant: they strip unknown fields and read
//   `saved.error` as any string, so an old receiver keeps working when a newer sender adds optional things;
// - exact schemas (`exactGameMessageSchema`, `exactHubMessageSchema`) refuse anything not listed: a sender must send
//   exactly these, and tests and the conformance kit check it.
import * as z from 'zod/mini';
import { DEFAULT_SAVE_BYTES, MAX_SAVE_BYTES, PROTOCOL_VERSION } from './constants.ts';
import { gameIdSchema, gameVersionSchema } from './manifest.ts';
import { saveDataSchema } from './save-data.ts';

/** The locales a game is told to use. English is the first one; Vietnamese is the player's choice (ADR-0023). */
export const LOCALES = ['vi', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** The theme the hub shows, resolved: the hub follows the device (ADR-0013). */
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Why the hub refused a save. A reader accepts any string here; new codes may be added without a new protocol. */
export const SAVE_ERROR_CODES = ['invalid', 'too-large', 'not-declared', 'storage-failed'] as const;
export type SaveErrorCode = (typeof SAVE_ERROR_CODES)[number];

const marker = z.literal(true);
const requestId = z.string().check(z.minLength(1), z.maxLength(64));

// What the notch and the home bar take of the frame on each side, in CSS pixels (ADR-0018, decision 6).
const side = z.number().check(z.gte(0));
const insetsFields = { top: side, right: side, bottom: side, left: side };
const insetsReader = z.optional(z.object(insetsFields));
const insetsExact = z.optional(z.strictObject(insetsFields));

// The fields of each message, shared by the tolerant and the exact schemas.

const helloFields = {
  tohe: marker,
  type: z.literal('hello'),
  protocol: z.literal(PROTOCOL_VERSION),
  id: gameIdSchema,
  version: gameVersionSchema,
};
const readyFields = { tohe: marker, type: z.literal('ready') };
const saveFields = (saveBytes: number) => ({
  tohe: marker,
  type: z.literal('save'),
  requestId,
  data: saveDataSchema(saveBytes),
});
const leaveFields = { tohe: marker, type: z.literal('leave') };
const soundFields = { tohe: marker, type: z.literal('sound'), muted: z.boolean() };
const languageFields = { tohe: marker, type: z.literal('language'), locale: z.enum(LOCALES) };
const inviteFields = { tohe: marker, type: z.literal('invite') };
const backedFields = { tohe: marker, type: z.literal('backed'), requestId, stay: z.boolean() };
const initFields = {
  tohe: marker,
  type: z.literal('init'),
  protocol: z.literal(PROTOCOL_VERSION),
  seed: z.uint32(),
  save: z.nullable(saveDataSchema(MAX_SAVE_BYTES)),
  locale: z.enum(LOCALES),
  muted: z.boolean(),
  theme: z.enum(THEMES),
  insets: insetsExact,
};
// A hub cached on a phone may be older than the game (§4.1), and hubs before ADR-0013 send no theme: a reader takes
// `init` without one.
const initReaderFields = { ...initFields, theme: z.optional(z.enum(THEMES)), insets: insetsReader };
const settingsFields = {
  tohe: marker,
  type: z.literal('settings'),
  muted: z.boolean(),
  theme: z.enum(THEMES),
  insets: insetsExact,
};
const savedOkFields = { tohe: marker, type: z.literal('saved'), requestId, ok: z.literal(true) };
const savedErrorFields = { tohe: marker, type: z.literal('saved'), requestId, ok: z.literal(false) };
const pauseFields = { tohe: marker, type: z.literal('pause') };
const resumeFields = { tohe: marker, type: z.literal('resume') };
const backFields = { tohe: marker, type: z.literal('back'), requestId };

// Readers: tolerant.

export const helloMessageSchema = z.object(helloFields);
export const readyMessageSchema = z.object(readyFields);

/** A `save` whose data fits `saveBytes`. */
export function saveMessageSchema(saveBytes: number = DEFAULT_SAVE_BYTES) {
  return z.object(saveFields(saveBytes));
}

export const leaveMessageSchema = z.object(leaveFields);
export const soundMessageSchema = z.object(soundFields);
export const languageMessageSchema = z.object(languageFields);
export const inviteMessageSchema = z.object(inviteFields);
export const backedMessageSchema = z.object(backedFields);

/** What the hub reads from a game whose save budget is `saveBytes`. */
export function createGameMessageSchema(saveBytes: number = DEFAULT_SAVE_BYTES) {
  return z.discriminatedUnion('type', [
    helloMessageSchema,
    readyMessageSchema,
    saveMessageSchema(saveBytes),
    leaveMessageSchema,
    soundMessageSchema,
    languageMessageSchema,
    inviteMessageSchema,
    backedMessageSchema,
  ]);
}

/** What the hub reads from a game, with the default save budget. */
export const gameMessageSchema = createGameMessageSchema();

export const initMessageSchema = z.object(initReaderFields);
export const settingsMessageSchema = z.object({ ...settingsFields, insets: insetsReader });
export const savedMessageSchema = z.discriminatedUnion('ok', [
  z.object(savedOkFields),
  z.object({ ...savedErrorFields, error: z.string() }),
]);
export const pauseMessageSchema = z.object(pauseFields);
export const resumeMessageSchema = z.object(resumeFields);
export const backMessageSchema = z.object(backFields);

/** What a game reads from the hub. */
export const hubMessageSchema = z.discriminatedUnion('type', [
  initMessageSchema,
  savedMessageSchema,
  pauseMessageSchema,
  resumeMessageSchema,
  settingsMessageSchema,
  backMessageSchema,
]);

// Exact: what a sender must send.

/** Exactly the messages a game may send, for a save budget of `saveBytes`. */
export function exactGameMessageSchema(saveBytes: number = DEFAULT_SAVE_BYTES) {
  return z.discriminatedUnion('type', [
    z.strictObject(helloFields),
    z.strictObject(readyFields),
    z.strictObject(saveFields(saveBytes)),
    z.strictObject(leaveFields),
    z.strictObject(soundFields),
    z.strictObject(languageFields),
    z.strictObject(inviteFields),
    z.strictObject(backedFields),
  ]);
}

/** `init` exactly as a sender sends it: `theme` required (ADR-0013). */
export const exactInitMessageSchema = z.strictObject(initFields);
/** `settings` exactly as a sender sends it. */
export const exactSettingsMessageSchema = z.strictObject(settingsFields);

/** Exactly the messages the hub may send. */
export const exactHubMessageSchema = z.discriminatedUnion('type', [
  exactInitMessageSchema,
  z.discriminatedUnion('ok', [
    z.strictObject(savedOkFields),
    z.strictObject({ ...savedErrorFields, error: z.enum(SAVE_ERROR_CODES) }),
  ]),
  z.strictObject(pauseFields),
  z.strictObject(resumeFields),
  exactSettingsMessageSchema,
  z.strictObject(backFields),
]);

/** What the notch and the home bar take of the frame on each side, in CSS pixels. */
export type Insets = Readonly<z.output<z.ZodMiniObject<typeof insetsFields>>>;
export type HelloMessage = z.output<typeof helloMessageSchema>;
export type ReadyMessage = z.output<typeof readyMessageSchema>;
export type SaveMessage = z.output<ReturnType<typeof saveMessageSchema>>;
export type LeaveMessage = z.output<typeof leaveMessageSchema>;
export type SoundMessage = z.output<typeof soundMessageSchema>;
export type LanguageMessage = z.output<typeof languageMessageSchema>;
export type InviteMessage = z.output<typeof inviteMessageSchema>;
export type BackedMessage = z.output<typeof backedMessageSchema>;
/** A message a game sends. */
export type GameMessage = z.output<ReturnType<typeof exactGameMessageSchema>>;
export type InitMessage = z.output<typeof initMessageSchema>;
export type SavedMessage = z.output<typeof savedMessageSchema>;
export type PauseMessage = z.output<typeof pauseMessageSchema>;
export type ResumeMessage = z.output<typeof resumeMessageSchema>;
export type BackMessage = z.output<typeof backMessageSchema>;
export type SettingsMessage = z.output<typeof settingsMessageSchema>;
/** A hub message as a game reads it: `saved.error` may be a code this version does not know. */
export type HubMessage = z.output<typeof hubMessageSchema>;
/** A message the hub sends. */
export type ExactHubMessage = z.output<typeof exactHubMessageSchema>;
export type ExactInitMessage = z.output<typeof exactInitMessageSchema>;
export type ExactSettingsMessage = z.output<typeof exactSettingsMessageSchema>;
