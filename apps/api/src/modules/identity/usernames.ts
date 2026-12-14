// Usernames (identity spec §2.2; ADR-0009 §2): 3 to 20 characters from a-z, 0-9, `_` and `.`, stored in lower case,
// unique, never renamed at MVP.

// What a route accepts before reading a username.
export const USERNAME_INPUT_MAX_LENGTH = 64;
const USERNAME_INPUT = /^[A-Za-z0-9_.]{3,20}$/;

// Trims white space, checks the raw input against the ASCII pattern, then lower-cases it. The pattern comes first, so
// a non-ASCII letter that lower-cases to ASCII (the Kelvin sign, U+212A, becomes `k`) is refused, not folded.
// Undefined when the input is not a username.
export function parseUsername(input: string): string | undefined {
  const trimmed = input.trim();
  if (!USERNAME_INPUT.test(trimmed)) return undefined;
  return trimmed.toLowerCase();
}
