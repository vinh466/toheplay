// Numbers of the Game Contract. Spec: docs/architecture/contracts/game-contract.md.

/** The Game Contract protocol this package speaks. The hub supports N and N−1; protocol 1 has no predecessor. */
export const PROTOCOL_VERSION = 1 as const;

/** The save budget when the manifest declares none: 64 KiB of UTF-8 JSON (v1 PRD §5.6). */
export const DEFAULT_SAVE_BYTES = 64 * 1024;

/** The largest save budget a manifest may declare: 1 MiB (v1 PRD §5.6, "A game may declare up to 1 MB"). */
export const MAX_SAVE_BYTES = 1024 * 1024;

/** The deepest nesting of arrays and objects in save data. `[A]`: chosen, not measured. */
export const MAX_SAVE_DEPTH = 64;

/** The handshake limit: from loading the game until `ready` (hub), from `connect()` until `init` (SDK). */
export const HANDSHAKE_TIMEOUT_MS = 10_000;

/**
 * How long the SDK waits for `saved` after it sends a `save`. Then `save()` rejects with `save-timeout`, so it always
 * settles, even when the hub is gone (§4.1, §7). `[A]`: chosen to match the handshake limit, not measured.
 */
export const SAVE_TIMEOUT_MS = 10_000;

/**
 * How long the hub waits for `backed` after it sends `back` (ADR-0018, decision 5). Then it shows its bar over the
 * game, and the next "back" leaves. `[A]`: chosen, not measured.
 */
export const BACK_TIMEOUT_MS = 1_000;
