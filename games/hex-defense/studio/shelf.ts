// The Studio's way to the shelf, the small server behind it (tools/studio.ts): the levels of the game, and writing one.
// Nothing else in the Studio talks to a server.
import type { Put } from './bench/bench.ts';
import type { Shelf } from './bench/lists.ts';

/** Throws when the server does not answer. */
export async function readShelf(): Promise<Shelf> {
  const answer = await fetch('./shelf');
  if (!answer.ok) throw new Error(`the shelf answers ${answer.status}`);
  return (await answer.json()) as Shelf;
}

/** `opened`: the version the level was read in; nothing for a new one. */
export async function writeLevel(id: string, file: unknown, opened: string | undefined): Promise<Put> {
  const answer = await fetch(`./levels/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ file, opened: opened ?? null }),
  });
  return (await answer.json()) as Put;
}
