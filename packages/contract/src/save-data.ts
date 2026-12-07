// Save data: what it may hold and how big it may be. Spec: docs/architecture/contracts/game-contract.md §8.
import * as z from 'zod/mini';
import { MAX_SAVE_DEPTH } from './constants.ts';

/** Any JSON value. */
export type JsonValue = z.infer<ReturnType<typeof z.json>>;

/** Why save data was refused before it was parsed. */
export type SaveDataProblem = 'invalid' | 'too-large';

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

function isPlainObject(value: object): value is Record<string, unknown> {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Checks raw save data before any schema walks it, without recursion, so hostile input can neither overflow the stack
 * nor slip past the budget:
 * - `invalid`: not JSON (a function, `undefined`, a non-finite number, a hole, a class instance, a cycle), `null` at
 *   the top, an own `__proto__` key (parsing would drop it), or more than `MAX_SAVE_DEPTH` nested arrays and objects;
 * - `too-large`: its JSON text is over `saveBytes`. The walk stops as soon as the count passes the budget.
 *
 * Returns `undefined` when the data is fine. The size counted is the size of the raw input, which equals `saveSize()`.
 */
export function inspectSaveData(data: unknown, saveBytes: number): SaveDataProblem | undefined {
  if (data === null) return 'invalid';
  let bytes = 0;
  const stack: { value: unknown; depth: number }[] = [{ value: data, depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop() as { value: unknown; depth: number };
    if (value === null || typeof value === 'boolean') {
      bytes += value === false ? 5 : 4;
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) return 'invalid';
      bytes += String(value).length;
    } else if (typeof value === 'string') {
      bytes += utf8Length(JSON.stringify(value));
    } else if (typeof value === 'object') {
      if (depth >= MAX_SAVE_DEPTH) return 'invalid';
      if (Array.isArray(value)) {
        bytes += 2 + Math.max(0, value.length - 1);
        if (bytes > saveBytes) return 'too-large';
        for (let i = value.length - 1; i >= 0; i--) {
          if (!(i in value)) return 'invalid';
          stack.push({ value: value[i], depth: depth + 1 });
        }
      } else {
        if (!isPlainObject(value)) return 'invalid';
        const keys = Object.keys(value);
        if (Object.getOwnPropertySymbols(value).length > 0) return 'invalid';
        bytes += 2 + Math.max(0, keys.length - 1);
        if (bytes > saveBytes) return 'too-large';
        for (let i = keys.length - 1; i >= 0; i--) {
          const key = keys[i] as string;
          if (key === '__proto__') return 'invalid';
          bytes += utf8Length(JSON.stringify(key)) + 1;
          stack.push({ value: value[key], depth: depth + 1 });
        }
      }
    } else {
      return 'invalid';
    }
    if (bytes > saveBytes) return 'too-large';
  }
  return undefined;
}

/** Save data that fits `saveBytes`: checked by `inspectSaveData`, then parsed as JSON. */
export function saveDataSchema(saveBytes: number) {
  return z.pipe(
    z.unknown().check(
      z.refine((value) => inspectSaveData(value, saveBytes) === undefined, {
        message: 'save data must be JSON, not null, within the depth limit and the budget',
        abort: true,
      }),
    ),
    z.json(),
  );
}
