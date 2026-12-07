// The postMessage protocol, protocol 1. Spec: docs/architecture/contracts/game-contract.md §4.
import * as z from 'zod/mini';
import { DEFAULT_SAVE_BYTES, PROTOCOL_VERSION } from './constants.ts';
import { gameIdSchema, gameVersionSchema } from './manifest.ts';

/** Any JSON value. */
export type JsonValue = z.infer<ReturnType<typeof z.json>>;

/** The locales a game is told to use. */
export const LOCALES = ['vi', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** Why the hub refused a save. */
export const SAVE_ERROR_CODES = ['invalid', 'too-large', 'not-declared', 'storage-failed'] as const;
export type SaveErrorCode = (typeof SAVE_ERROR_CODES)[number];

/** Length of a string in UTF-8 bytes, without relying on `TextEncoder`. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** The size a save counts against the budget: the UTF-8 bytes of its JSON text. */
export function saveSize(data: JsonValue): number {
  return utf8Length(JSON.stringify(data));
}

/** Save data: any JSON value except `null`, which `init` uses for "no save". */
export const saveDataSchema = z
  .json()
  .check(z.refine((value) => value !== null, { message: 'save data must not be null' }));

/** Save data that fits a budget in bytes. */
export function saveDataWithin(saveBytes: number) {
  return saveDataSchema.check(
    z.refine((value) => saveSize(value) <= saveBytes, { message: `save data is over ${saveBytes} bytes` }),
  );
}

const marker = z.literal(true);
const requestId = z.string().check(z.minLength(1), z.maxLength(64));

// Game → hub.

export const helloMessageSchema = z.strictObject({
  tohe: marker,
  type: z.literal('hello'),
  protocol: z.literal(PROTOCOL_VERSION),
  id: gameIdSchema,
  version: gameVersionSchema,
});

export const readyMessageSchema = z.strictObject({
  tohe: marker,
  type: z.literal('ready'),
});

/** A `save` whose data fits `saveBytes`. */
export function saveMessageSchema(saveBytes: number = DEFAULT_SAVE_BYTES) {
  return z.strictObject({
    tohe: marker,
    type: z.literal('save'),
    requestId,
    data: saveDataWithin(saveBytes),
  });
}

/** Every message a game may send, for a game whose save budget is `saveBytes`. */
export function createGameMessageSchema(saveBytes: number = DEFAULT_SAVE_BYTES) {
  return z.discriminatedUnion('type', [helloMessageSchema, readyMessageSchema, saveMessageSchema(saveBytes)]);
}

/** Every message a game may send, with the default save budget. */
export const gameMessageSchema = createGameMessageSchema();

// Hub → game.

export const initMessageSchema = z.strictObject({
  tohe: marker,
  type: z.literal('init'),
  protocol: z.literal(PROTOCOL_VERSION),
  seed: z.uint32(),
  save: z.nullable(saveDataSchema),
  locale: z.enum(LOCALES),
  muted: z.boolean(),
});

export const savedMessageSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    tohe: marker,
    type: z.literal('saved'),
    requestId,
    ok: z.literal(true),
  }),
  z.strictObject({
    tohe: marker,
    type: z.literal('saved'),
    requestId,
    ok: z.literal(false),
    error: z.enum(SAVE_ERROR_CODES),
  }),
]);

export const pauseMessageSchema = z.strictObject({
  tohe: marker,
  type: z.literal('pause'),
});

export const resumeMessageSchema = z.strictObject({
  tohe: marker,
  type: z.literal('resume'),
});

/** Every message the hub may send. */
export const hubMessageSchema = z.discriminatedUnion('type', [
  initMessageSchema,
  savedMessageSchema,
  pauseMessageSchema,
  resumeMessageSchema,
]);

export type HelloMessage = z.output<typeof helloMessageSchema>;
export type ReadyMessage = z.output<typeof readyMessageSchema>;
export type SaveMessage = z.output<ReturnType<typeof saveMessageSchema>>;
export type GameMessage = z.output<typeof gameMessageSchema>;
export type InitMessage = z.output<typeof initMessageSchema>;
export type SavedMessage = z.output<typeof savedMessageSchema>;
export type PauseMessage = z.output<typeof pauseMessageSchema>;
export type ResumeMessage = z.output<typeof resumeMessageSchema>;
export type HubMessage = z.output<typeof hubMessageSchema>;
