# Packet K11: Saves module and the save-sync protocol

- **Milestone:** M0, the walking skeleton.
- **Tier:** T3 (an API contract and a data schema). The owner decides the points under "Decisions for the owner"
  before any work starts; the owner merges.
- **Worker:** `builder`, effort high (a sync protocol the Play app and later accounts must fit).
- **Depends on:** K4 merged (`@toheplay/contract`: `inspectSaveData`, the save limits) and K8 merged (identity's
  profile resolver, the outbox, the body limit). It adds a workspace link from `apps/api` to `@toheplay/contract`, so
  it takes a turn in the lockfile queue.

## Goal

The server half of "a save made offline reaches Postgres after reconnecting" (M0 plan): the `saves` module, its
endpoints, and a short spec of the sync protocol, so that K5 builds the client half against a written contract. No
document specifies saves on the server yet; this packet writes the first one.

## Read first

- `AGENTS.md`, `docs/guides/development.md`.
- ADR-0002 rules 1, 2 and 5 ("the device is the first database"; sync is owned by `saves`).
- `docs/architecture/contracts/game-contract.md` §8 (save budgets and limits) and §11; `packages/contract`
  (`inspectSaveData`, `DEFAULT_SAVE_BYTES`, `MAX_SAVE_BYTES`).
- `docs/architecture/identity.md` §4.1 (profile ownership, `not_found`), §3.10 (`identity.profile_deleted`), §8 TH-24.
- K8's `platform/outbox.ts`, `platform/http` (body limit, CSRF and origin) and identity's public entry (the resolver).
- K4 review findings left for this work (M0 log, K4 entry): L5 (`U+0000` and lone surrogates against `jsonb`) and
  "the server enforces the same save limits".

## Decisions for the owner

Proposed by the master and accepted by the owner as written (2026-12-07, after reading PR #11: "ok hết, merge và
làm đi").

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| V1 | Table | `saves.saves`: `profile_id uuid`, `game_id text`, `revision bigint`, `data text`, `bytes integer`, `updated_at timestamptz`; PK `(profile_id, game_id)`. No foreign key to `identity`. `data` holds `JSON.stringify` of the validated value, so `U+0000` and lone surrogates appear only as ASCII escapes. `saves.deleted_profiles (profile_id uuid PK, deleted_at)` records deleted profiles (V5) | One save per game and profile (contract §8). Another module's table is never referenced (ADR-0002 rule 1). `jsonb` refuses those escapes (L5); `text` keeps them, and the server never queries inside a save |
| V2 | Sync | Compare-and-set on `revision`. A push carries `baseRevision` (`null` for the first save). A match stores the save and returns the new revision (a first save gets `1`); a mismatch, including a non-null base with no row, returns `409 {error: "conflict", revision, updatedAt}` (both `null` when there is no row). Client rule in M0: the device wins **only when its save descends from a server revision** (its base is not `null`): it pushes again on top of the server's revision. A first push that conflicts means the device lost its local copy (for example, browser storage evicted while the cookie survived): the Play app takes the server save and keeps its own local save aside in IndexedDB, unpushed and not lost, until accounts bring a choice | ADR-0002 rule 5 protects the device copy; this rule also protects the server copy from a device that started over. Revisions cost one column now and let accounts (several devices) add a real choice or merge later without changing the table or the endpoints |
| V3 | Endpoints | `GET /api/saves/{profileId}` → `{saves: [{gameId, revision, updatedAt, bytes}]}`; `GET /api/saves/{profileId}/{gameId}` → the save with `data`; `POST /api/saves/{profileId}/{gameId}` with `{baseRevision, data}` → `{revision, updatedAt}`. Every call goes through identity's resolver (`404 not_found` when the device does not own the profile; it also marks the profile used, K8); the `POST` passes the CSRF and origin check | The list lets the client pull only what changed (K5: pull within 2.5 s). Same ownership and CSRF rules as identity §4.1 and §5.3 |
| V4 | Server limits | The save route raises the body limit to `MAX_SAVE_BYTES` + 4 KiB, checked before parsing. The server refuses what `inspectSaveData` refuses (`400 {error: "invalid_save"}`). It accepts saves only for known games: `TOHE_KNOWN_GAMES`, a list of `id` or `id:saveBytes` (dev `hello`), with `DEFAULT_SAVE_BYTES` (64 KiB) unless an entry says more, capped at `MAX_SAVE_BYTES` (1 MiB); over the game's budget is `413 {error: "too_large"}`; an unknown id is `404 not_found`. The `catalog` module replaces the list later; K9 turns it into a chart value | Same limits as the contract (§8, "the `saves` module enforces the same cap"). Without a catalog the server cannot read a game's manifest; the list stops a client from filling storage under made-up game ids, and the per-game budget keeps `hello` at 64 KiB |
| V5 | Deletion | `saves` subscribes to `identity.profile_deleted`: in one transaction it records the profile in `saves.deleted_profiles` and deletes its saves; the handler is idempotent. A push checks `deleted_profiles` in its own transaction and answers `404` for a listed profile | Saves belong to the profile (identity §2); TH-24 (other modules drop the profile's data). Without the record, a push that resolved just before the delete and commits after the event would leave an orphan that nothing deletes, since retired ids never come back |
| V6 | Push rate | 60 pushes per 10 minutes per profile `[A]`, through a limiter that identity exposes from `index.ts` (rate limits are identity's, ADR-0004); `429 {error: "try_later"}`. The Play app coalesces pushes per game, so a normal player stays far below it | Unlimited re-pushes of up to 1 MiB churn WAL and storage on the one database |
| V7 | Spec home | `docs/architecture/contracts/save-sync.md`, `status: proposed` until the owner accepts it: the endpoints, revisions, conflict and the client rules K5 must follow (write IndexedDB first, never overwrite an unpushed local save on pull, V2's conflict rule, coalesce pushes, back off on `429` and errors) | Contracts are artefacts (ADR-0002 rule 2); K5 needs a written client contract |
| V8 | Decision record | As with K4, the accepted packet is the decision record and `save-sync.md` carries the result. If the owner prefers an ADR (ADR-0001 threshold: contract, data schema), the master writes a new ADR before the build | One home per fact |

## Scope

**In:**

1. `docs/architecture/contracts/save-sync.md` (V7), linked from `docs/architecture/overview.md`.
2. **`apps/api/src/modules/saves/`**: migrations for schema `saves` (V1); routes (V3); limits (V4, V6); the
   `identity.profile_deleted` subscriber (V5); the public entry `index.ts`. It reaches identity only through
   `modules/identity/index.ts`, and the contract only through `@toheplay/contract`.
3. **`apps/api/package.json`:** the workspace dependency `@toheplay/contract`.
4. **Tests** on Testcontainers:
   - first push (revision `1`), update, conflict (`409` with the current revision), a non-null base with no row,
     replay with the right base;
   - another device's profile and no cookie give `404`; a `POST` without the right `Origin` gives `403`;
   - an unknown game id gives `404`; a save over the game's budget gives `413`; a 2 MiB body gives `413` before it
     is parsed; invalid data, deep nesting and an own `__proto__` give `400`;
   - a save holding `\u0000` and a lone surrogate reads back as a value deep-equal, code unit for code unit, to the
     value pushed (L5);
   - deleting a profile removes its saves, also when the event is delivered twice; a push that resolves before a
     delete and commits after it leaves no row;
   - two concurrent pushes on the same base: exactly one wins;
   - the push limit gives `429`;
   - a profile used only through saves calls is marked used (K8's resolver).
5. **OpenAPI:** `apps/api/openapi.json` regenerated.
6. **Docs:** `docs/guides/development.md`, `TOHE_KNOWN_GAMES`; `docs/architecture/contracts/game-contract.md` §8,
   the sentence that names "the `saves` module (K8)": it becomes K11 and links `save-sync.md`.

**Out:**

- The client side of sync (K5), accounts and merges, the `catalog` module, save history or backups.
- Any new dependency. A new one is a stop: report it.

## Paths you may change

`apps/api/**`, `pnpm-lock.yaml` (through pnpm only; the workspace link only), `docs/architecture/contracts/save-sync.md`,
`docs/architecture/contracts/game-contract.md` (the §8 sentence only), `docs/architecture/overview.md` (a link),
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
