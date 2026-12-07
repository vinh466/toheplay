# Packet K11: Saves module and the save-sync protocol

- **Milestone:** M0, the walking skeleton.
- **Tier:** T3 (an API contract and a data schema). The owner decides the points under "Decisions for the owner"
  before any work starts; the owner merges.
- **Worker:** `builder`, effort high (a sync protocol the Play app and later accounts must fit).
- **Depends on:** K8 merged (identity's profile check, the outbox).

## Goal

The server half of "a save made offline reaches Postgres after reconnecting" (M0 plan): the `saves` module, its
endpoints, and a short spec of the sync protocol, so that K5 builds the client half against a written contract. No
document specifies saves on the server yet; this packet writes the first one.

## Read first

- `AGENTS.md`, `docs/guides/development.md`.
- ADR-0002 rules 1, 2 and 5 ("the device is the first database"; sync is owned by `saves`).
- `docs/architecture/contracts/game-contract.md` §8 (save budgets and limits) and §11; `packages/contract`
  (`inspectSaveData`, `MAX_SAVE_BYTES`).
- `docs/architecture/identity.md` §4.1 (profile ownership, `not_found`), §3.10 (`identity.profile_deleted`).
- K8's `platform/outbox.ts` and identity's public entry.
- K4 review findings left for this work (M0 log, K4 entry): L5 (`U+0000` and lone surrogates against `jsonb`) and
  "the server enforces the same save limits".

## Decisions for the owner

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| V1 | Table | `saves.saves`: `profile_id uuid`, `game_id text`, `revision bigint`, `data text`, `bytes integer`, `updated_at timestamptz`; PK `(profile_id, game_id)`. No foreign key to `identity` | One save per game and profile (contract §8). Another module's table is never referenced (ADR-0002 rule 1). `text` holds the JSON exactly as validated, so `U+0000` and lone surrogates (L5), which `jsonb` refuses, cannot break a save; the server never queries inside a save |
| V2 | Sync | Compare-and-set on `revision`. A push carries `baseRevision` (or `null` for the first save). A match stores the save and returns `revision + 1`; a mismatch returns `409 {error: "conflict", revision, updatedAt}`. In M0 the client's rule is "the device wins": a device profile lives on one device, so on a conflict the Play app pushes its local save again on top of the server's revision | ADR-0002 rule 5. Revisions cost one column now and let accounts (several devices) add a real choice or merge later without changing the table or the endpoints |
| V3 | Endpoints | `GET /api/saves/{profileId}` → `{saves: [{gameId, revision, updatedAt, bytes}]}`; `GET /api/saves/{profileId}/{gameId}` → the save with `data`; `POST /api/saves/{profileId}/{gameId}` with `{baseRevision, data}` → `{revision, updatedAt}`. Every call resolves the profile through identity (`404 not_found` when the device does not own it); the `POST` passes the CSRF and origin check | The list lets the client pull only what changed (K5: pull within 2.5 s). Same ownership and CSRF rules as identity §4.1 and §5.3 |
| V4 | Server limits | The server refuses what `inspectSaveData` refuses (`400 {error: "invalid"}`) and anything over `MAX_SAVE_BYTES`, 1 MiB (`413 {error: "too-large"}`). It accepts saves only for known game ids: in M0 a configured list, `TOHE_KNOWN_GAMES` (dev `hello`), which the `catalog` module replaces later; an unknown id is `404 not_found`. The per-game budget stays with the hub until `catalog` knows the manifests `[A]` | Same limits as the contract (§8, "the `saves` module enforces the same cap"). Without a catalog the server cannot read a game's budget; the known-games list stops a client from filling storage under made-up game ids |
| V5 | Deletion | `saves` subscribes to `identity.profile_deleted` and deletes that profile's saves; the handler is idempotent | Saves belong to the profile (identity §2); the outbox delivers at least once (K8 I2) |
| V6 | Spec home | `docs/architecture/contracts/save-sync.md`, `status: proposed` until the owner accepts it: the endpoints, revisions, conflict, limits, the client rules K5 must follow (write IndexedDB first, never overwrite an unpushed local save on pull, push with back-off) | Contracts are artefacts (ADR-0002 rule 2); K5 needs a written client contract |

## Scope

**In:**

1. `docs/architecture/contracts/save-sync.md` (V6), linked from `docs/architecture/overview.md`.
2. **`apps/api/src/modules/saves/`**: migrations for schema `saves` (V1); routes (V3); limits (V4); the
   `identity.profile_deleted` subscriber (V5); the public entry `index.ts`. It reaches identity only through
   `modules/identity/index.ts`.
3. **Tests** on Testcontainers:
   - first push, update, conflict (`409` with the current revision), replay with the right base;
   - another device's profile and no cookie give `404`; a `POST` without the right `Origin` gives `403`;
   - an unknown game id gives `404`; invalid data, a save over 1 MiB, deep nesting and an own `__proto__` are refused;
   - a save holding `\u0000` and a lone surrogate round-trips byte for byte (L5);
   - deleting a profile removes its saves, also when the event is delivered twice;
   - two concurrent pushes on the same base: exactly one wins.
4. **OpenAPI:** `apps/api/openapi.json` regenerated.
5. **Docs:** `docs/guides/development.md`, `TOHE_KNOWN_GAMES`.

**Out:**

- The client side of sync (K5), accounts and merges, the `catalog` module, save history or backups.
- Any new dependency. A new one is a stop: report it.

## Paths you may change

`apps/api/**`, `docs/architecture/contracts/save-sync.md`, `docs/architecture/overview.md` (a link),
`docs/guides/development.md`, `.env.example`.

## Done when

Run with Node 26, with Docker available:

- `pnpm install --frozen-lockfile`, then `pnpm verify` (integration tests included) pass. Paste the tail.
- With the K2 stack up: migrate; create a device profile through Caddy; push a save for `hello`, read it back, push a
  stale base and get `409`. Stop the API and run `pnpm stack:reset`.
- `apps/api/openapi.json` is current; the boundary check passes; `node scripts/check-docs.ts` passes.

## Constraints

- Tests use their own throwaway containers. Never touch another Compose project.
- Never weaken a check. Do not commit, push or open a PR. Do not start file watchers.

## Report

Return: the files changed; the commands run with the tails of their output; every deviation from this packet and
why; open questions for the save-sync spec.
