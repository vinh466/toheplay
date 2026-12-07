// Profile names and avatars (identity spec §3.3; packet K8, decisions I5 and I6).
import { randomInt } from 'node:crypto';

// I5: a closed set of placeholder keys `[A]`; the art and the final set come with P1 or the design work.
export const AVATARS = [
  'avatar-1',
  'avatar-2',
  'avatar-3',
  'avatar-4',
  'avatar-5',
  'avatar-6',
  'avatar-7',
  'avatar-8',
] as const;
export type Avatar = (typeof AVATARS)[number];

export const NAME_MAX_CODE_POINTS = 64;
// What the API accepts before normalising, in UTF-16 code units: generous for 64 code points plus stripped controls,
// small enough that normalising a request costs nothing.
export const NAME_INPUT_MAX_LENGTH = 256;

// Control characters (Cc) and the bidirectional controls of §3.3 step 2. U+200D (zero-width joiner) is kept.
const STRIPPED = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

export type NameResult = { readonly ok: true; readonly name: string } | { readonly ok: false };

// §3.3 steps 1–4: NFC, strip controls, trim, then 0–64 code points. An empty result is valid here (step 5 gives it a
// suggested name). A string that is not well-formed UTF-16 (a lone surrogate) is refused, since it cannot be stored
// as written.
export function normaliseName(input: string): NameResult {
  if (!input.isWellFormed()) return { ok: false };
  const name = input.normalize('NFC').replace(STRIPPED, '').trim();
  if ([...name].length > NAME_MAX_CODE_POINTS) return { ok: false };
  return { ok: true, name };
}

// The name filter of §3.3 [v1 L338]. M0 ships the interface with an empty word list `[A]`; the list is a P1 item.
export interface NameFilter {
  // True when the name may be shown.
  allows(name: string): boolean;
}

export const emptyNameFilter: NameFilter = { allows: () => true };

// I6 `[A]`: "Người chơi NNNN", four random digits.
export function suggestedName(): string {
  return `Người chơi ${randomInt(0, 10_000).toString().padStart(4, '0')}`;
}

export function randomAvatar(): Avatar {
  return AVATARS[randomInt(0, AVATARS.length)] ?? 'avatar-1';
}
