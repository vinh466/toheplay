// Numbers of the Game Contract. Spec: docs/architecture/contracts/game-contract.md.

/** The Game Contract protocol this package speaks. The hub supports N and N−1; protocol 1 has no predecessor. */
export const PROTOCOL_VERSION = 1 as const;

/** The save budget when the manifest declares none: 64 KiB of UTF-8 JSON. */
export const DEFAULT_SAVE_BYTES = 64 * 1024;

/** The handshake limit: from loading the game until `ready` (hub), from `connect()` until `init` (SDK). */
export const HANDSHAKE_TIMEOUT_MS = 10_000;
