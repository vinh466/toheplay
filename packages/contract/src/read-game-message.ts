// How the hub reads one message from a game: a message, a refused `save` that must still be answered, or nothing.
// One helper, so the hub and the conformance kit apply the same rules. Spec: docs/architecture/contracts/
// game-contract.md §4.1 (tolerant readers) and §4.4 (a refused save is answered).
import * as z from 'zod/mini';
import { createGameMessageSchema } from './messages.ts';
import { inspectSaveData } from './save-data.ts';

/** A game message as the hub reads it: unknown fields dropped. */
export type ReadGameMessage = z.output<ReturnType<typeof createGameMessageSchema>>;

/** What `readGameMessage` makes of one raw message. */
export type GameMessageReading =
  /** A message that parses with the game's budget. */
  | { readonly kind: 'message'; readonly message: ReadGameMessage }
  /** A `save` whose `requestId` is readable but whose data is refused: answer `saved` with `ok: false` and `error`. */
  | { readonly kind: 'refused'; readonly requestId: string; readonly error: 'invalid' | 'too-large' }
  /** Anything else: not ours, an unknown type, or fields that do not parse. Ignore it. */
  | { readonly kind: 'ignore' };

const requestIdSchema = z.string().check(z.minLength(1), z.maxLength(64));
const schemas = new Map<number, ReturnType<typeof createGameMessageSchema>>();

function schemaFor(saveBytes: number) {
  let schema = schemas.get(saveBytes);
  if (!schema) {
    schema = createGameMessageSchema(saveBytes);
    schemas.set(saveBytes, schema);
  }
  return schema;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads `raw`, one message a game sent, against the game's save budget `saveBytes`.
 *
 * A `save` with the marker and a readable `requestId` is never ignored: when its data does not pass, it is refused
 * with `too-large` or `invalid` (§7), so the game is not left waiting. Whether the game may save at all (the
 * `not-declared` code) depends on its manifest, which the caller checks.
 */
export function readGameMessage(raw: unknown, saveBytes: number): GameMessageReading {
  const parsed = schemaFor(saveBytes).safeParse(raw);
  if (parsed.success) return { kind: 'message', message: parsed.data };
  if (!isRecord(raw) || raw.tohe !== true || raw.type !== 'save') return { kind: 'ignore' };
  const requestId = requestIdSchema.safeParse(raw.requestId);
  if (!requestId.success) return { kind: 'ignore' };
  return { kind: 'refused', requestId: requestId.data, error: inspectSaveData(raw.data, saveBytes) ?? 'invalid' };
}
