// Avatars (identity spec §3.2; packet K8, decision I5). The username is a profile's only name (§2.2).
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

export function randomAvatar(): Avatar {
  return AVATARS[randomInt(0, AVATARS.length)] ?? 'avatar-1';
}
