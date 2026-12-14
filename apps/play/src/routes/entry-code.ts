// The code a link brought (packet K5b, B2; identity §4, TH-39): read from `#invite=<code>` or `#link=<code>` as the
// page starts or its fragment changes, then removed from the URL at once with `history.replaceState`, so it does not
// stay in the history. The site (`/`) never handles a code.
import { type EntryCode, readFragment } from '../sync/entry.ts';

let current: EntryCode | undefined;
const listeners = new Set<() => void>();

/** Takes a code from the fragment, if there is one, and removes the fragment. */
export function captureEntryCode(): void {
  if (!/^#(invite|link)=/.test(location.hash)) return;
  const code = readFragment(location.hash);
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  if (!code) return;
  current = code;
  for (const listener of [...listeners]) listener();
}

/** Forgets the code once it is used. */
export function clearEntryCode(): void {
  current = undefined;
  for (const listener of [...listeners]) listener();
}

export const entryCode = {
  get: (): EntryCode | undefined => current,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
