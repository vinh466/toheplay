// The Studio's way to the shelf, the small server behind it (tools/studio.ts): the levels of the game, and writing one.
// Nothing else in the Studio talks to a server.

export interface OnShelf {
  readonly id: string;
  readonly version: string;
  readonly file: unknown;
}
export interface Shelf {
  readonly levels: readonly OnShelf[];
  /** Sketches that are no levels yet. */
  readonly starts: readonly { readonly id: string; readonly draft: unknown }[];
}
export type Put = { readonly version: string } | { readonly refused: string };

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
