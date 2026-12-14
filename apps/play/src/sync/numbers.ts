// Sync's numbers (packet K5b, B4, B5, B7), described in docs/architecture/play.md, "Sync".

/** Two pushes of one profile and game start at least this far apart (save sync §7, rule 4). */
export const PUSH_SPACING_MS = 20_000;
/** What `fetch` lets every `keepalive` request of a page carry at once (rule 5). */
export const KEEPALIVE_BUDGET_BYTES = 64 * 1024;
/** The first back-off after a `5xx` or a network error; doubled each failure `[A]`. */
export const BACKOFF_BASE_MS = 1_000;
/** The longest back-off `[A]`. */
export const BACKOFF_CAP_MS = 5 * 60_000;
/** A `429` without a usable `Retry-After` waits this long `[A]`. */
export const DEFAULT_RETRY_AFTER_MS = 60_000;

/** The wait after the `failures`-th failure in a row: full jitter over `min(cap, base × 2^(failures − 1))`. */
export function backoffDelay(failures: number, random: () => number): number {
  const ceiling = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, failures - 1));
  return Math.floor(random() * ceiling);
}

const encoder = new TextEncoder();

/** The UTF-8 size of a request body, as `keepalive`'s budget counts it. */
export function bodyBytes(body: string): number {
  return encoder.encode(body).length;
}
