/**
 * A link into the hub: to the shelf, or to one game by its id. An invite travels in the fragment, which no server sees
 * (identity §4), and the hub takes it out of the address as it starts.
 */
export function inviteLink(origin: string, gameId: string, code?: string): string {
  const invite = code === undefined ? '' : `#invite=${code.replaceAll('-', '')}`;
  return `${origin}/play/${gameId}${invite}`;
}
