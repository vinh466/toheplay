// The production headers of a game's files: one source for the conformance kit and the games host (K9).
// Decisions C3 and C5 of packet K10, changed by ADR-0008 (one origin per game) and ADR-0009 (noindex) in packet K5a.
// Spec: docs/architecture/contracts/game-contract.md §6 and §11.

/** True when `value` is exactly an `http:` or `https:` origin, such as `https://toheplay.vn`. */
export function isHttpOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
}

/**
 * The `Content-Security-Policy` of a game's files. `playersOrigin` is the origin of the hub that frames the game;
 * nothing else may frame it.
 *
 * - `sandbox allow-scripts allow-same-origin`: the same sandbox as the hub's iframe (§6.1), so a file opened on its
 *   own gets it too. The game keeps its own origin, which is never the hub's (ADR-0008, decisions 2 and 5).
 * - `script-src 'self' 'wasm-unsafe-eval'`: no `eval`, no inline scripts (§11); WebAssembly may compile (C5).
 * - `style-src 'self' 'unsafe-inline'`: inline styles may apply (C5); `img-src`, `font-src` and `connect-src` stay
 *   `'self'`, so no style can send data out.
 * - `worker-src 'self' blob:` (C5).
 */
export function gameContentSecurityPolicy(playersOrigin: string): string {
  if (!isHttpOrigin(playersOrigin))
    throw new TypeError(`players' origin must be an http(s) origin, got ${playersOrigin}`);
  return [
    'sandbox allow-scripts allow-same-origin',
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${playersOrigin}`,
  ].join('; ');
}

/** The game's service worker, at the top of its folder: `tohe-game-sw` writes it (packet K5c, O4 and O8). */
export const GAME_WORKER_FILE = 'sw.js';

/**
 * Every header a game's file is served with, except `Content-Type`. `file` is the file's path inside the game's
 * folder. Builds are immutable, so their files cache forever; the worker alone is `no-cache`, so the browser checks
 * it for an update each time (packet K5c, O8).
 */
export function gameFileHeaders(playersOrigin: string, file = ''): Record<string, string> {
  return {
    'Content-Security-Policy': gameContentSecurityPolicy(playersOrigin),
    // A game's own files are same-origin to it and need no CORS header; the files are public and served without
    // credentials, so `*` exposes nothing (§6.3).
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    // The app is closed: nothing is indexed (ADR-0009, decision 1).
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': file === GAME_WORKER_FILE ? 'no-cache' : 'public, max-age=31536000, immutable',
  };
}
