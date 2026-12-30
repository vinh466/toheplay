// A level's name by content, as tools/seal.ts writes it: here with what a page and a worker have, and Node has it too.
import { canonical } from '../../rules/level.ts';

export async function hashOf(file: Readonly<Record<string, unknown>>): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(file)));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
