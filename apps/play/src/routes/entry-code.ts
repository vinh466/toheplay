// The invite a link brought (packet K5b, B2; identity §4, TH-39): read from `#invite=<code>` as the page starts or its
// fragment changes, then removed from the URL at once with `history.replaceState`, so it does not stay in the
// history. The site (`/`) never handles a code. The auth screen hands an invite back here when its sign-in needs
// another try (a new username, the provider was down).
import { readFragment } from '../sync/entry.ts';

/** An invite on its way to the username screen, with the username tried last, if any. */
export interface EntryCode {
  readonly code: string;
  readonly username?: string;
}

let current: EntryCode | undefined;
const listeners = new Set<() => void>();

function set(next: EntryCode | undefined): void {
  current = next;
  for (const listener of [...listeners]) listener();
}

/** Takes an invite from the fragment, if there is one, and removes the fragment. */
export function captureEntryCode(): void {
  if (!/^#invite=/.test(location.hash)) return;
  const code = readFragment(location.hash);
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  if (code) set({ code });
}

/** Offers an invite to the username screen again. */
export function offerEntryCode(code: EntryCode): void {
  set(code);
}

/** Forgets the invite once it is used. */
export function clearEntryCode(): void {
  set(undefined);
}

export const entryCode = {
  get: (): EntryCode | undefined => current,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

let redirectQuery: string | undefined;

/**
 * On `/play/auth`: takes the provider's redirect (`?code=…&state=…`) and removes it from the URL at once, before the
 * router starts, so it stays in no history entry (identity TH-39).
 */
export function captureSignInRedirect(): void {
  if (location.pathname !== '/play/auth' || location.search === '') return;
  redirectQuery = location.search.slice(1);
  history.replaceState(history.state, '', `${location.pathname}${location.hash}`);
}

/** The redirect's query, once: a second call answers `undefined`. */
export function takeSignInRedirect(): string | undefined {
  const query = redirectQuery;
  redirectQuery = undefined;
  return query;
}
